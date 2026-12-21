"""Maintain the static tournament feed with Python 3.11+ (standard library only)."""
import argparse
from datetime import date, datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import re
import shutil
import sys
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
JST = timezone(timedelta(hours=9))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def timestamp(value):
    require(isinstance(value, str) and re.fullmatch(
        r"\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)", value),
        "日時には時差を含めてください（例 2027-01-23T21:00:00+09:00）")
    return datetime.fromisoformat(value).astimezone(JST)


def fields(obj, allowed):
    require(isinstance(obj, dict), "JSON オブジェクトを指定してください")
    extra = obj.keys() - set(allowed.split())
    require(not extra, f"公開項目にないキーです {sorted(extra)}")


def text(value, field, pattern=None):
    if isinstance(value, dict):
        fields(value, "ja en")
        values = list(value.values())
    else:
        values = [value]
    require(values and all(isinstance(v, str) and v.strip() and
                           (not pattern or re.fullmatch(pattern, v)) for v in values),
            f"{field} の値を確認してください")


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def validate_history(player, key, root):
    if key not in player:
        return
    entries = player[key]
    require(isinstance(entries, list), f"{key} は配列です")
    urls = set()
    for entry in entries:
        fields(entry, "date url" if key == "documents" else "date spec")
        day = entry.get("date")
        require(isinstance(day, str) and date.fromisoformat(day).isoformat() == day,
                "日付は YYYY-MM-DD で指定してください")
        if key == "machines":
            text(entry.get("spec"), "spec")
            continue
        text(entry.get("url"), "url",
             r"(?:https://[^\s]+|profiles/(?!.*\.\.)[\w./-]+\.(?:pdf|txt|md))")
        url = entry["url"]
        paths = set(url.values()) if isinstance(url, dict) else {url}
        require(urls.isdisjoint(paths), "版ごとに異なる文書URLを指定してください")
        urls.update(paths)
        for path in paths:
            if path.startswith("profiles/"):
                require((root / path).is_file(), f"文書が見つかりません {path}")
    entries.sort(key=lambda entry: entry["date"], reverse=True)


def validate_player(player, *, root=None):
    extra = " ggs website websiteText authorWebsite documents machines" if root else ""
    fields(player, "name author nationality profile document" + extra)
    require("name" in player or "ggs" in player, "AI名またはGGS IDを指定してください")
    for name in ("name", "author", "nationality", "profile"):
        if name in player:
            text(player[name], name)
    if "ggs" in player:
        require(isinstance(player["ggs"], str) and re.fullmatch(r"\S+", player["ggs"]),
                "GGS名を確認してください")
    if "document" in player:
        text(player["document"], "document", r"(?:https://[^\s]+|profiles/(?!.*\.\.)[^\\:?#]+)")
    for key in ("website", "authorWebsite"):
        if key in player:
            text(player[key], key, r"https://[^\s]+")
    if "websiteText" in player:
        require("website" in player, "websiteText を指定する場合は website も指定してください")
        text(player["websiteText"], "websiteText")
    for key in ("documents", "machines"):
        validate_history(player, key, root)


def player_id(name):
    return (name.get("en") or name["ja"]) if isinstance(name, dict) else name


def player_key(name):
    return player_id(name).strip().casefold()


def load_players(path):
    records = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else []
    require(isinstance(records, list), "players.json は配列です")
    aliases = {}
    for player in records:
        validate_player(player, root=path.parent.parent)
        for alias in {player_key(player[key]) for key in ("name", "ggs") if key in player}:
            require(alias not in aliases, f"players.json でAI名またはGGS名が重複しています {alias}")
            aliases[alias] = player
    return records, aliases


def make_feed(events, aliases):
    """Resolve event rosters against shared profiles without rewriting the event files."""
    directory = {player_key(p.get("name") or p["ggs"]): p for p in aliases.values()}
    feed = []
    for event in events:
        roster = {}
        entrants = [] if event.get("external") else event["participants"]
        for entry in entrants:
            alias = player_key(entry["name"])
            player = aliases.get(alias)
            if player is None:
                # Retain profile fields from older event records when only a name is supplied.
                player = directory.setdefault(alias, {})
                player.update(entry)
            roster[player_key(player.get("name") or player["ggs"])] = player
        public = dict(event)
        if event.get("results"):
            public["results"] = []
            for row in event["results"]:
                alias = player_key(row["name"])
                player = aliases.get(alias)
                if player is None:
                    player = directory.setdefault(alias, {})
                    player.setdefault("ggs", row["name"])
                roster[player_key(player.get("name") or player["ggs"])] = player
                # Link to the same profile even if the server sends a different spelling.
                identifier = player.get("ggs") or player_id(player["name"])
                public["results"].append({**row, "playerId": identifier})
        if not event.get("external"):
            public["participants"] = list(roster.values())
        feed.append(public)
    return feed, [directory[key] for key in sorted(directory)]


def validate_matchups(results, matchups):
    require(isinstance(matchups, list) and matchups, "matchups は空でない配列です")
    totals = {r["name"]: [r.get("byes", 0), 0, 0] for r in results}
    seen = set()
    for match in matchups:
        fields(match, "a b wins draws losses")
        a, b = match.get("a"), match.get("b")
        require(isinstance(a, str) and isinstance(b, str) and a in totals and b in totals and a != b,
                "対戦表のGGS IDを確認してください")
        pair = frozenset((a, b))
        require(pair not in seen, f"対戦表で組み合わせが重複しています {a} / {b}")
        seen.add(pair)
        counts = [match.get(k) for k in ("wins", "draws", "losses")]
        require(all(type(n) is int and n >= 0 for n in counts) and sum(counts), "対戦表の勝敗を確認してください")
        for i, count in enumerate(counts):
            totals[a][i] += count
            totals[b][2 - i] += count
    for row in results:
        require(totals[row["name"]] == [row["wins"], row["draws"], row["losses"]],
                f"対戦表と順位表の勝敗が一致しません {row['name']}")


def validate(event, key, root=ROOT, pending_games=False):
    fields(event, "id month name start format minutes tentative rules notice form deadline "
                  "participants results matchups ggsId youtube extraSeconds threads external stream gamesFile")
    require(event.get("id") == key and re.fullmatch(r"[A-Za-z0-9-]+", key), "ファイル名と id を確認してください")
    month = event.get("month")
    require(isinstance(month, str) and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month), "month は YYYY-MM です")
    if event.get("ggsId") is not None:
        require(isinstance(event["ggsId"], str) and re.fullmatch("[0-9]+", event["ggsId"]), "ggsId は数字の文字列です")
    start = timestamp(event["start"]) if event.get("start") is not None else None
    if start:
        require(start.strftime("%Y-%m") == month, "start の日本時間と month が一致しません")
    if event.get("deadline") is not None:
        deadline = timestamp(event["deadline"])
        require(not start or deadline <= start, "deadline が開始日時より後です")
    for name in ("name", "notice", "format"):
        if name == "format" or name in event:
            text(event.get(name), name)
    require(number(event.get("minutes")) and event["minutes"] > 0, "minutes は正の数です")
    if "threads" in event:
        require(type(event["threads"]) is int and event["threads"] > 0, "threads は正の整数です")
    if "extraSeconds" in event:
        require(type(event["extraSeconds"]) is int and event["extraSeconds"] > 0, "extraSeconds は正の整数です")
    if "external" in event:
        external = event["external"]
        fields(external, "organizer url")
        require(event.get("form") is None, "他の主催者の大会には申込フォームを設定できません")
        text(external.get("organizer"), "organizer")
        text(external.get("url"), "url", r"https://[^\s]+")
    if "stream" in event:
        fields(event["stream"], "format conditions")
        for field in ("format", "conditions"):
            value = event["stream"].get(field)
            require(isinstance(value, str) and value.strip(), f"stream.{field} は文字列です")
    require(type(event.get("tentative")) is bool, "tentative は true または false です")
    if event.get("form") is not None:
        text(event["form"], "form", r"https://(?:forms\.gle/[\w-]+|docs\.google\.com/forms/d/(?:e/)?[\w-]+/viewform)(?:\?[^\s]*)?")
    if "gamesFile" in event:
        require(isinstance(event["gamesFile"], str) and re.fullmatch(r"data/games/[A-Za-z0-9-]+\.js", event["gamesFile"]),
                "gamesFile のパスを確認してください")
        if not pending_games:
            require((root / event["gamesFile"]).is_file(), f"棋譜ファイルが見つかりません {event['gamesFile']}")
    if event.get("youtube") is not None:
        require(isinstance(event["youtube"], str) and
                re.fullmatch(r"https://www\.youtube\.com/watch\?v=[\w-]+", event["youtube"]), "YouTube URL が不正です")
    for name in ("rules", "participants"):
        require(isinstance(event.get(name), list), f"{name} は配列です")
    for pair in event["rules"]:
        require(isinstance(pair, list) and len(pair) == 2, "rules は [項目, 内容] の配列です")
        for item in pair:
            text(item, "rules")
    for player in event["participants"]:
        validate_player(player)
    if event.get("results") is None:
        require("matchups" not in event, "対戦表には順位表が必要です")
        return
    require(isinstance(event["results"], list), "results は配列または null です")
    seen = set()
    last_rank = 0
    for index, row in enumerate(event["results"], 1):
        fields(row, "rank name wins draws losses points average bf byes")
        text(row.get("name"), "results.name")
        require(isinstance(row["name"], str) and player_key(row["name"]) not in seen, "順位表の名前を確認してください")
        seen.add(player_key(row["name"]))
        rank = row.get("rank")
        require(type(rank) is int and 1 <= rank <= index and rank >= last_rank, "順位順に並べてください")
        last_rank = rank
        for name in ("wins", "draws", "losses"):
            require(type(row.get(name)) is int and row[name] >= 0, f"{name} は0以上の整数です")
        for name in ("points", "average"):
            require(name not in row or number(row[name]), f"{name} は数値です")
        if "bf" in row:
            require(number(row["bf"]) and 0 <= row["bf"] <= 1, "BFは0から1までの数値です")
        if "byes" in row:
            require(type(row["byes"]) is int and 0 <= row["byes"] <= row["wins"], "不戦勝の数を確認してください")
    if "matchups" in event:
        validate_matchups(event["results"], event["matchups"])


def encode(data):
    return json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)


def write_if_changed(path, content):
    if path.exists() and path.read_text(encoding="utf-8") == content:
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        temp_path.write_text(content, encoding="utf-8", newline="\n")
        os.replace(temp_path, path)
    finally:
        temp_path.unlink(missing_ok=True)


def load_events(folder):
    events = {}
    for path in sorted(folder.glob("*.json")):
        try:
            events[path.stem] = json.loads(path.read_text(encoding="utf-8-sig"))
            validate(events[path.stem], path.stem)
        except ValueError as error:
            raise ValueError(f"{path.name}: {error}") from error
    return events


# Match RankingsDetector.text() in GGS_Tournament_Operation/tournament_stream/ggs.py.
RANK_ROW = re.compile(
    r"(\d+)\. (\S+) / Points: (-?\d+(?:\.\d+)?) / (\d+)-(\d+)-(\d+)"
    r"(?: / Avg\. disc difference: ([+-]\d+\.\d{2}))?"
)


def read_results(path, ggs_id):
    # Both blocks must agree. A file still being written must not replace the standings.
    english, sep, japanese = path.read_text(encoding="utf-8-sig").strip().partition("\n\n")
    lines = english.splitlines()
    require(sep and lines[:2] == [f"Tournament Results (Tournament {ggs_id})", "Win-Draw-Loss"]
            and len(lines) > 2, "results.txt の大会ID・見出し・出力完了を確認してください")
    rows = []
    expected = [f"大会結果（トーナメント{ggs_id}）"]
    for i, line in enumerate(lines[2:], 3):
        match = RANK_ROW.fullmatch(line)
        require(match, f"results.txt の{i}行目を読み取れません")
        rank, name, points, wins, draws, losses, average = match.groups()
        row = dict(rank=int(rank), name=name, wins=int(wins), draws=int(draws),
                   losses=int(losses), points=float(points))
        translated = f"{rank}位: {name} / {points}点 / {wins}勝{draws}分{losses}敗"
        if average is not None:
            row["average"] = float(average)
            translated += f" / 平均石差 {average}"
        expected.append(translated)
        rows.append(row)
    require(expected == japanese.splitlines(), "results.txt の英語と日本語の結果が一致しません")
    return rows


def merge_results(event, folder, ggs_id):
    standings = read_results(folder / "results.txt", ggs_id)
    previous = event.get("results") or []
    if previous:
        core = [{k: v for k, v in row.items() if k not in ("bf", "byes")} for row in previous]
        require(core == standings, "登録済みの結果と異なります。訂正する場合は patch で results を更新してください")
        standings = [dict(row) for row in previous]
    event["results"] = standings
    path = folder / "web-results.json"
    if not path.exists():
        return
    details = json.loads(path.read_text(encoding="utf-8-sig"))
    fields(details, "tournament_id bf byes matchups")
    require(details.get("tournament_id") == ggs_id, "web-results.json の大会IDが一致しません")
    names = {row["name"] for row in standings}
    for key in ("bf", "byes"):
        values = details.get(key, {})
        require(isinstance(values, dict) and values.keys() <= names,
                f"web-results.json の {key} のGGS IDを確認してください")
        for row in standings:
            if row["name"] in values:
                value = values[row["name"]]
                require(key not in row or row[key] == value, f"登録済みの {key} と異なります")
                row[key] = value
    if "matchups" in details:
        require("matchups" not in event or event["matchups"] == details["matchups"], "登録済みの対戦表と異なります")
        event["matchups"] = details["matchups"]


def validate_games(games):
    require(isinstance(games, list) and len(games) > 0, "web-games.json は空でない配列です")
    for game in games:
        require(isinstance(game, dict), "web-games.json の各要素はオブジェクトです")
        for req in ("id", "b", "w", "s", "m", "fb", "fw"):
            require(req in game, f"web-games.json に {req} がありません")
        require(isinstance(game["s"], str) and len(game["s"]) == 64, "初期盤面は64文字です")
        require(isinstance(game["m"], list), "棋譜の手順は配列です")


def render_games_js(event_id, games):
    payload = json.dumps(games, ensure_ascii=False, separators=(",", ":"))
    return (
        f"// Generated by tools/update.py for {event_id}. Do not edit by hand.\n"
        f"window.tournamentGames = window.tournamentGames || {{}};\n"
        f"window.tournamentGames[{json.dumps(event_id)}] = {payload};\n"
    )


def import_run(event, folder, *, public_video=False, require_results=False):
    session = json.loads((folder / "session.json").read_text(encoding="utf-8-sig"))
    require(isinstance(session, dict) and session.get("mode") in ("live", "web-only"),
            "本番配信またはWebのみの実行記録を指定してください")
    require(not public_video or session["mode"] == "live", "Webのみの実行には配信URLがありません")
    require(session.get("privacy", "public") == "public", "非公開・限定公開の配信です")
    ggs_id = session.get("tournament_id")
    require(isinstance(ggs_id, str) and re.fullmatch("[0-9]+", ggs_id), "tournament_id が不正です")
    require(event.get("ggsId") in (None, ggs_id), "登録済みの GGS 大会IDと一致しません")
    start = timestamp(session.get("start_jst"))
    require(event["month"] == start.strftime("%Y-%m"), "開催月が一致しません")
    if event.get("start"):
        require(timestamp(event["start"]) == start, "登録済みの開始日時と一致しません")
    updated = {**event, "ggsId": ggs_id, "start": event.get("start") or start.isoformat()}
    if public_video:
        # Older session.json files do not record privacy, even for private tests.
        url = session.get("youtube_url")
        require(url and url == f"https://www.youtube.com/watch?v={session.get('broadcast_id', '')}",
                "配信URLと broadcast_id を確認してください")
        updated["youtube"] = url
    results = folder / "results.txt"
    if require_results or results.exists() or session.get("results_file"):
        merge_results(updated, folder, ggs_id)
    return updated


def add_revision(args, root, player):
    require(player and player.get("ggs", "").casefold() == args.ggs.casefold(),
            "players.json に登録したGGS IDを指定してください")
    day = date.fromisoformat(args.date).isoformat()
    require(day == args.date, "日付は YYYY-MM-DD で指定してください")
    if args.command == "add-machine":
        player.setdefault("machines", []).insert(0, {"date": day, "spec": args.spec})
        validate_player(player, root=root)
        return

    # Each submission gets its own file, even if the source name or day is reused.
    ggs = player["ggs"]
    require(re.fullmatch(r"[\w-]+", ggs), "保存先に使用できないGGS IDです")
    ext = args.file.suffix.lower()
    require(ext in (".pdf", ".txt", ".md"), "PDF、TXT、MD ファイルを指定してください")
    require(args.file.is_file() and args.file.stat().st_size, "文書ファイルを確認してください")
    folder = root / "profiles" / ggs
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"{day}{ext}"
    version = 1
    while target.exists():
        version += 1
        target = folder / f"{day}-{version}{ext}"
    with args.file.open("rb") as source, target.open("xb") as snapshot:
        shutil.copyfileobj(source, snapshot)
    player.setdefault("documents", []).insert(0, {"date": day, "url": target.relative_to(root).as_posix()})
    validate_player(player, root=root)


def update(args, root=ROOT):
    folder = root / "data" / "tournaments"
    player_path = root / "data" / "players.json"
    records, players = load_players(player_path)
    events = load_events(folder)
    require(events or args.command == "new", "大会データがありません")
    if args.command in ("add-document", "add-machine"):
        add_revision(args, root, players.get(player_key(args.ggs)))
        write_if_changed(player_path, encode(records) + "\n")
    if args.command in ("new", "patch", "import-run"):
        key = args.id
        games_data = None
        if args.command == "new":
            require(key not in events, f"{key} は登録済みです")
            event = dict(id=key, month=key[:7], start=None, format={"ja": "総当たり戦", "en": "Round robin"},
                         minutes=args.minutes, threads=args.threads, tentative=True, rules=[], form=None, deadline=None,
                         participants=[], results=None)
        else:
            require(key in events, f"{key} が見つかりません")
            if args.command == "import-run":
                event = import_run(events[key], args.folder, public_video=args.public_video,
                                   require_results=args.require_results)
                games_src = args.folder / "web-games.json"
                if games_src.exists() and event.get("results"):
                    games_data = json.loads(games_src.read_text(encoding="utf-8-sig"))
                    validate_games(games_data)
                    event["gamesFile"] = f"data/games/{key}.js"
            else:
                patch = json.loads(sys.stdin.buffer.read() if args.file == "-" else Path(args.file).read_bytes())
                require(isinstance(patch, dict), "更新する項目を JSON オブジェクトで指定してください")
                event = {**events[key], **patch}
        validate(event, key, root=root, pending_games=bool(games_data))
        if args.dry_run:
            print(encode(event))
            return
        if games_data is not None:
            games_dir = root / "data" / "games"
            games_dir.mkdir(parents=True, exist_ok=True)
            write_if_changed(games_dir / f"{key}.js", render_games_js(key, games_data))
        events[key] = event
        write_if_changed(folder / f"{key}.json", encode(event) + "\n")

    output = root / "tournaments.js"
    data, directory = make_feed([events[key] for key in sorted(events)], players)
    content = ("// Generated by tools/update.py from data/\n"
               f"window.tournaments = {encode(data)};\n"
               f"window.playerDirectory = {encode(directory)};\n")
    if args.command == "check":
        require(output.is_file() and output.read_text(encoding="utf-8") == content,
                "tournaments.js が古いため build を実行してください")
    else:
        write_if_changed(output, content)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(required=True, dest="command")
    commands.add_parser("build", help="Validate JSON and regenerate tournaments.js")
    commands.add_parser("check", help="Validate JSON and check tournaments.js without writing")
    document = commands.add_parser("add-document", help="Archive a dated engine profile")
    machine = commands.add_parser("add-machine", help="Record a dated hardware configuration")
    for command in (document, machine):
        command.add_argument("ggs", help="GGS ID")
        command.add_argument("date", help="YYYY-MM-DD")
    document.add_argument("file", type=Path)
    machine.add_argument("spec", help="Hardware specifications")
    new = commands.add_parser("new", help="Create a tentative round robin")
    new.add_argument("--minutes", required=True, type=float)
    new.add_argument("--threads", default=8, type=int, help="シンクロ戦の2局合計で使用できるスレッド数")
    patch = commands.add_parser("patch", help="Replace only the specified top-level fields")
    run = commands.add_parser("import-run", help="Import a GGS_Tournament_Operation run folder")
    for command in (new, patch, run):
        command.add_argument("id", help="Website event ID, e.g. 2027-01")
        command.add_argument("--dry-run", action="store_true", help="Print the proposed event without writing")
    patch.add_argument("file", help="JSON file or - for stdin")
    run.add_argument("folder", type=Path, help="Folder containing session.json and optionally results.txt")
    run.add_argument("--require-results", action="store_true", help="Fail unless the final table is available")
    run.add_argument("--public-video", action="store_true", help="Include the YouTube link after verifying it is public")
    try:
        update(parser.parse_args())
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()

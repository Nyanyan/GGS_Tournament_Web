"""Maintain the static tournament feed with Python 3.11+ (standard library only)."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import re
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


def validate_player(player, *, shared=False):
    fields(player, "name author profile document" + (" ggs" if shared else ""))
    for name in ("name", "author", "profile"):
        if name == "name" or name in player:
            text(player.get(name), name)
    if "ggs" in player:
        require(isinstance(player["ggs"], str) and re.fullmatch(r"\S+", player["ggs"]),
                "GGS名を確認してください")
    if "document" in player:
        text(player["document"], "document", r"(?:https://[^\s]+|profiles/(?!.*\.\.)[^\\:?#]+)")


def player_key(name):
    if isinstance(name, dict):
        name = name.get("en") or name["ja"]
    return name.strip().casefold()


def load_players(path):
    records = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else []
    require(isinstance(records, list), "players.json は配列です")
    aliases = {}
    for player in records:
        validate_player(player, shared=True)
        for alias in {player_key(player["name"]), player_key(player.get("ggs", player["name"]))}:
            require(alias not in aliases, f"players.json でAI名またはGGS名が重複しています {alias}")
            aliases[alias] = player
    return aliases


def make_feed(events, aliases):
    """Resolve event rosters against shared profiles without rewriting the event files."""
    directory = {player_key(p["name"]): p for p in aliases.values()}
    feed = []
    for event in events:
        if event.get("external"):
            feed.append(event)
            continue
        roster = {}
        results = [{"name": row["name"]} for row in event.get("results") or []]
        for entry in event["participants"] + results:
            alias = player_key(entry["name"])
            if alias in aliases:
                player = aliases[alias]
            else:
                # Retain profile fields from older event records when only a name is supplied.
                player = directory.setdefault(alias, {})
                player.update(entry)
            roster[player_key(player["name"])] = player
        feed.append({**event, "participants": list(roster.values())})
    return feed, [directory[key] for key in sorted(directory)]


def validate(event, key):
    fields(event, "id month name start format minutes tentative rules notice form deadline "
                  "participants results ggsId youtube extraSeconds external stream")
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
        return
    require(isinstance(event["results"], list), "results は配列または null です")
    seen = set()
    last_rank = 0
    for index, row in enumerate(event["results"], 1):
        fields(row, "rank name wins draws losses points average")
        text(row.get("name"), "results.name")
        require(isinstance(row["name"], str) and row["name"] not in seen, "順位表の名前を確認してください")
        seen.add(row["name"])
        rank = row.get("rank")
        require(type(rank) is int and 1 <= rank <= index and rank >= last_rank, "順位順に並べてください")
        last_rank = rank
        for name in ("wins", "draws", "losses"):
            require(type(row.get(name)) is int and row[name] >= 0, f"{name} は0以上の整数です")
        for name in ("points", "average"):
            require(name not in row or number(row[name]), f"{name} は数値です")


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
        standings = read_results(results, ggs_id)
        require(not event.get("results") or event["results"] == standings,
                "登録済みの結果と異なります。訂正する場合は patch で results を更新してください")
        updated["results"] = standings
    return updated


def update(args, root=ROOT):
    folder = root / "data" / "tournaments"
    players = load_players(root / "data" / "players.json")
    events = load_events(folder)
    if args.command in ("new", "patch", "import-run"):
        key = args.id
        if args.command == "new":
            require(key not in events, f"{key} は登録済みです")
            event = dict(id=key, month=key[:7], start=None, format={"ja": "総当たり戦", "en": "Round robin"},
                         minutes=args.minutes, tentative=True, rules=[], form=None, deadline=None,
                         participants=[], results=None)
        else:
            require(key in events, f"{key} が見つかりません")
            if args.command == "import-run":
                event = import_run(events[key], args.folder, public_video=args.public_video,
                                   require_results=args.require_results)
            else:
                patch = json.loads(sys.stdin.buffer.read() if args.file == "-" else Path(args.file).read_bytes())
                require(isinstance(patch, dict), "更新する項目を JSON オブジェクトで指定してください")
                event = {**events[key], **patch}
        validate(event, key)
        if args.dry_run:
            print(encode(event))
            return
        events[key] = event
        write_if_changed(folder / f"{key}.json", encode(event) + "\n")

    require(events, "大会データがありません")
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
    new = commands.add_parser("new", help="Create a tentative round robin")
    new.add_argument("--minutes", required=True, type=float)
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

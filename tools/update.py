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


def validate(event, key):
    fields(event, "id month name start format minutes tentative rules notice form deadline "
                  "participants results ggsId youtube")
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
        fields(player, "name author profile document")
        for name in ("name", "author", "profile"):
            if name == "name" or name in player:
                text(player.get(name), name)
        if "document" in player:
            text(player["document"], "document", r"(?:https://[^\s]+|profiles/(?!.*\.\.)[^\\:?#]+)")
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


def update(args, root=ROOT):
    folder = root / "data" / "tournaments"
    events = load_events(folder)
    if args.command in ("new", "patch"):
        key = args.id
        if args.command == "new":
            require(key not in events, f"{key} は登録済みです")
            event = dict(id=key, month=key[:7], start=None, format={"ja": "総当たり戦", "en": "Round robin"},
                         minutes=args.minutes, tentative=True, rules=[], form=None, deadline=None,
                         participants=[], results=None)
        else:
            require(key in events, f"{key} が見つかりません")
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
    data = [events[key] for key in sorted(events)]
    content = "// Generated by tools/update.py from data/tournaments/*.json\nconst tournaments = " + encode(data) + ";\n"
    if args.command == "check":
        require(output.is_file() and output.read_text(encoding="utf-8") == content,
                "tournaments.js が古いため build を実行してください")
    else:
        write_if_changed(output, content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(required=True, dest="command")
    commands.add_parser("build", help="Validate JSON and regenerate tournaments.js")
    commands.add_parser("check", help="Validate JSON and check tournaments.js without writing")
    new = commands.add_parser("new", help="Create a tentative round robin")
    new.add_argument("--minutes", required=True, type=float)
    patch = commands.add_parser("patch", help="Replace only the specified top-level fields")
    for command in (new, patch):
        command.add_argument("id", help="Website event ID, e.g. 2027-01")
        command.add_argument("--dry-run", action="store_true", help="Print the proposed event without writing")
    patch.add_argument("file", help="JSON file or - for stdin")
    try:
        update(parser.parse_args())
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()

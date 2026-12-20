"""Extract tournament game records from GGS_Kifu_Collector into data/games/<event_id>.js."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
MOVE_RE = re.compile(
    r"^\|\s*(\d+):\s*([A-Ha-h][1-8]|PA|pa|PASS|pass)"
    r"(?:/([+-]?\d+(?:\.\d+)?)(?:/([+-]?\d+(?:\.\d+)?))?)?",
    re.M,
)
DIRS = [(-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)]


def parse_raw_moves(raw_text):
    parsed = {}
    for num, coord, ev_str, tm_str in MOVE_RE.findall(raw_text):
        idx = int(num)
        c = "PA" if coord.upper().startswith("PA") else coord.upper()
        parts = [c]
        if ev_str is not None and ev_str != "":
            ev = float(ev_str)
            parts.append(f"{ev:.2f}".rstrip("0").rstrip(".") if "." in f"{ev:.2f}" else f"{ev:.2f}")
            if tm_str is not None and tm_str != "":
                tm = float(tm_str)
                parts.append(f"{tm:.2f}".rstrip("0").rstrip(".") if "." in f"{tm:.2f}" else f"{tm:.2f}")
        parsed[idx] = "/".join(parts)
    return [parsed[k] for k in sorted(parsed)]


def compact_iso(ts):
    if not ts:
        return ""
    return re.sub(r"\.\d+(?=[+-]|Z)", "", ts).replace("+00:00", "Z")


def replay_final_counts(board_64, initial_turn, moves):
    board = [
        ["B" if ch in ("*", "X", "B") else "W" if ch in ("O", "W") else "." for ch in board_64[r * 8:(r + 1) * 8]]
        for r in range(8)
    ]
    turn = "W" if initial_turn == "white" else "B"

    def flips(x, y, color):
        if board[y][x] != ".":
            return []
        opp = "W" if color == "B" else "B"
        out = []
        for dx, dy in DIRS:
            cx, cy = x + dx, y + dy
            line = []
            while 0 <= cx < 8 and 0 <= cy < 8 and board[cy][cx] == opp:
                line.append((cx, cy))
                cx += dx
                cy += dy
            if line and 0 <= cx < 8 and 0 <= cy < 8 and board[cy][cx] == color:
                out.extend(line)
        return out

    for entry in moves:
        coord = entry.split("/")[0].upper()
        if coord in ("PA", "PASS"):
            turn = "W" if turn == "B" else "B"
            continue
        x = ord(coord[0]) - ord("A")
        y = int(coord[1]) - 1
        fl = flips(x, y, turn)
        if not fl:
            other = "W" if turn == "B" else "B"
            fl = flips(x, y, other)
            if fl:
                turn = other
        board[y][x] = turn
        for fx, fy in fl:
            board[fy][fx] = turn
        turn = "W" if turn == "B" else "B"

    b = sum(row.count("B") for row in board)
    w = sum(row.count("W") for row in board)
    return b, w


def filename_to_iso(name):
    m = re.match(r"^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})_", name)
    if not m:
        return ""
    y, mo, d, h, mi, s = m.groups()
    return f"{y}-{mo}-{d}T{h}:{mi}:{s}Z"


def import_event_games(event_id, records_dir, start_after, start_before=None, errors_dir=None):
    ev_path = ROOT / "data" / "tournaments" / f"{event_id}.json"
    ev = json.loads(ev_path.read_text(encoding="utf-8-sig"))
    players_lower = {r["name"].lower(): r["name"] for r in (ev.get("results") or [])}
    if not players_lower:
        raise ValueError(f"{event_id} has no results")

    min_day = start_after[:10].replace("-", "")
    max_day = start_before[:10].replace("-", "") if start_before else None
    raw_games = []
    seen_keys = set()

    for d in sorted(Path(records_dir).iterdir()):
        if not d.is_dir():
            continue
        day = d.name[:8]
        if day.isdigit():
            if day < min_day:
                continue
            if max_day and day > max_day:
                continue
        mp = d / "metadata.json"
        rp = d / "raw.txt"
        if not mp.exists() or not rp.exists():
            continue
        m = json.loads(mp.read_text(encoding="utf-8-sig"))
        st = m.get("start_time", "")
        if st < start_after:
            continue
        if start_before and st > start_before:
            continue
        mid = str(m.get("match_id", ""))
        b = players_lower.get((m.get("black_player") or "").lower())
        w = players_lower.get((m.get("white_player") or "").lower())
        if not b or not w:
            continue
        # In GGS synchro matches, game .1 reverses colors relative to "(p0 vs. p1)".
        if mid.endswith(".1"):
            b, w = w, b
        moves = parse_raw_moves(rp.read_text(encoding="utf-8", errors="replace"))
        if not moves:
            moves = [("PA" if mv.upper().startswith("PA") else mv.upper()) for mv in m.get("moves", [])]
        key = (b, w, m["initial_board_64"], mid)
        seen_keys.add(key)
        raw_games.append({
            "b": b,
            "w": w,
            "t": m.get("game_type", "s8r14"),
            "s": m["initial_board_64"],
            "turn": "W" if m.get("initial_turn") == "white" else "B",
            "m": moves,
            "fb": int(m["final_black_count"]),
            "fw": int(m["final_white_count"]),
            "ts": compact_iso(st),
            "mid": mid,
        })

    # Also recover valid games rejected by GGS_Kifu_Collector (e.g. empty-square winner bonus
    # or .1 sign mismatch in its validator, or timeout games with complete move logs).
    if errors_dir is None:
        candidate = Path(records_dir).parent.parent / "errors"
        if candidate.is_dir():
            errors_dir = candidate
    recovered = 0
    if errors_dir and Path(errors_dir).is_dir():
        # Index already-loaded games by (initial_board_64, base_mid) for timeout partner inference
        by_board_base = defaultdict(list)
        for g in raw_games:
            by_board_base[(g["s"], g["mid"].split(".")[0])].append(g)

        err_items = []
        for ep in sorted(Path(errors_dir).iterdir()):
            if not ep.is_file() or ep.suffix != ".json":
                continue
            day = ep.name[:8]
            if day.isdigit():
                if day < min_day:
                    continue
                if max_day and day > max_day:
                    continue
            ts = filename_to_iso(ep.name)
            if not ts or ts < start_after:
                continue
            if start_before and ts > start_before:
                continue
            d = json.loads(ep.read_text(encoding="utf-8-sig"))
            if d.get("game_type") != "s8r14":
                continue
            mid = str(d.get("match_id") or "")
            board64 = d.get("initial_board_64") or ""
            if len(board64) != 64 or not mid:
                continue
            has_players = bool(d.get("black_player") and d.get("white_player"))
            err_items.append((0 if has_players else 1, ts, mid, board64, d))

        err_items.sort(key=lambda item: (item[0], item[1], item[2]))
        for _, ts, mid, board64, d in err_items:
            b = players_lower.get((d.get("black_player") or "").lower())
            w = players_lower.get((d.get("white_player") or "").lower())
            timeout_loser = None
            if b and w:
                if mid.endswith(".1"):
                    b, w = w, b
            else:
                # Timeout records in GGS_Kifu_Collector omit black_player/white_player;
                # infer colors from the partner game sharing (initial_board_64, base_mid).
                partners = [g for g in by_board_base.get((board64, mid.split(".")[0]), []) if g["mid"] != mid]
                if len(partners) != 1:
                    continue
                b, w = partners[0]["w"], partners[0]["b"]
                res = str(d.get("result_from_ggs") or "")
                if "(*)" in res:
                    timeout_loser = "B"
                elif "(O)" in res:
                    timeout_loser = "W"
            key = (b, w, board64, mid)
            if key in seen_keys:
                continue
            raw_text = "\n".join(d.get("raw_log") or [])
            moves = parse_raw_moves(raw_text)
            if not moves:
                moves = [("PA" if mv.upper().startswith("PA") else mv.upper()) for mv in (d.get("moves") or [])]
            if not moves:
                continue
            if timeout_loser == "B":
                fb, fw = 0, 64
            elif timeout_loser == "W":
                fb, fw = 64, 0
            else:
                fb, fw = replay_final_counts(board64, d.get("initial_turn", "black"), moves)
            seen_keys.add(key)
            rec_obj = {
                "b": b,
                "w": w,
                "t": d.get("game_type", "s8r14"),
                "s": board64,
                "turn": "W" if d.get("initial_turn") == "white" else "B",
                "m": moves,
                "fb": fb,
                "fw": fw,
                "ts": ts,
                "mid": mid,
            }
            raw_games.append(rec_obj)
            by_board_base[(board64, mid.split(".")[0])].append(rec_obj)
            recovered += 1

    raw_games.sort(key=lambda g: (g["ts"], g["mid"], g["b"], g["w"]))
    for i, g in enumerate(raw_games, 1):
        g["id"] = str(i)

    groups = defaultdict(list)
    for g in raw_games:
        base = g["mid"].split(".")[0]
        key = (tuple(sorted((g["b"], g["w"]))), g["s"], base)
        groups[key].append(g)

    paired = 0
    for grp in groups.values():
        if len(grp) == 2 and grp[0]["b"] == grp[1]["w"] and grp[0]["w"] == grp[1]["b"]:
            grp.sort(key=lambda g: g["mid"])
            grp[0]["pair"] = grp[1]["id"]
            grp[1]["pair"] = grp[0]["id"]
            # Align timestamp to the earlier game so paired games sort together
            earlier = min(grp[0]["ts"], grp[1]["ts"])
            grp[0]["ts"] = earlier
            grp[1]["ts"] = earlier
            paired += 1

    singles = sum(1 for g in raw_games if "pair" not in g)
    out_dir = ROOT / "data" / "games"
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{event_id}.js"
    payload = json.dumps(raw_games, ensure_ascii=False, separators=(",", ":"))
    content = (
        f"// Generated by tools/import_games.py for {event_id}. Do not edit by hand.\n"
        f"window.tournamentGames = window.tournamentGames || {{}};\n"
        f"window.tournamentGames[{json.dumps(event_id)}] = {payload};\n"
    )
    out_path.write_text(content, encoding="utf-8", newline="\n")
    print(f"Wrote {out_path} ({len(raw_games)} games, {recovered} recovered from errors, {paired} synchro pairs, {singles} singles, {len(content):,} bytes)")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("event_id")
    parser.add_argument("records_dir")
    parser.add_argument("--start-after", required=True)
    parser.add_argument("--start-before", default=None)
    parser.add_argument("--errors-dir", default=None)
    args = parser.parse_args()
    import_event_games(args.event_id, args.records_dir, args.start_after, args.start_before, args.errors_dir)


if __name__ == "__main__":
    main()

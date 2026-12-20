"""End-to-end tests of the updater, without a live stream or network."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
RESULTS = """Tournament Results (Tournament 31)
Win-Draw-Loss
1. PlayerA / Points: 1.5 / 1-1-0 / Avg. disc difference: +2.50
1. PlayerB / Points: 1.5 / 1-1-0 / Avg. disc difference: +2.50
3. PlayerC / Points: 0 / 0-0-2

大会結果（トーナメント31）
1位: PlayerA / 1.5点 / 1勝1分0敗 / 平均石差 +2.50
1位: PlayerB / 1.5点 / 1勝1分0敗 / 平均石差 +2.50
3位: PlayerC / 0点 / 0勝0分2敗"""


class UpdateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "tools").mkdir()
        shutil.copy(ROOT / "tools/update.py", self.root / "tools")
        self.data = self.root / "data/tournaments"
        self.data.mkdir(parents=True)
        self.event = self.data / "2027-01.json"
        self.players = self.data.parent / "players.json"
        self.output = self.root / "tournaments.js"
        self.session = self.root / "GGS LIVE 31"
        self.session.mkdir()
        self.meta = dict(mode="live", tournament_id="31", start_jst="2027-01-23T21:00:00+09:00",
                         broadcast_id="example", youtube_url="https://www.youtube.com/watch?v=example",
                         scene_collection="private metadata")
        self.cli("new", "2027-01", "--minutes", "1")

    def cli(self, *args, patch=None, fail=False):
        result = subprocess.run([sys.executable, self.root / "tools/update.py", *args],
                                input=json.dumps(patch, ensure_ascii=False), capture_output=True,
                                encoding="utf-8", cwd=self.root)
        if fail:
            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("Traceback", result.stderr)
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def load(self):
        return json.loads(self.event.read_bytes())

    def feed(self):
        data = self.output.read_text(encoding="utf-8").split("window.tournaments = ", 1)[1]
        events, directory = data.split(";\nwindow.playerDirectory = ")
        return json.loads(events), json.loads(directory.rstrip(";\n"))

    def test_shared_profile_across_registrations_and_imported_results(self):
        profile = dict(name="Alpha", ggs="PlayerA", author="Dev",
                       document={"ja": "https://example.org/ja", "en": "https://example.org/en"})
        self.players.write_text(json.dumps([profile]), encoding="utf-8")
        self.cli("patch", "2027-01", "-", patch={"participants": [{"name": "Alpha"}]})
        self.cli("new", "2027-02", "--minutes", "1")
        self.cli("patch", "2027-02", "-", patch={"participants": [{"name": "playera"}]})
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results")
        events, people = self.feed()
        self.assertEqual(people, [profile, {"ggs": "PlayerB"}, {"ggs": "PlayerC"}])
        self.assertEqual(events[0]["participants"], people)
        self.assertEqual(events[1]["participants"], [profile])
        self.assertEqual(self.load()["participants"], [{"name": "Alpha"}])
        self.assertEqual(self.load()["results"][0]["name"], "PlayerA")
        before = self.event.read_bytes()
        profile["document"] = "https://example.org/revised"
        self.players.write_text(json.dumps([profile]), encoding="utf-8")
        self.cli("check", fail=True)
        self.cli("build")
        events, people = self.feed()
        self.assertEqual(people[0], profile)
        self.assertTrue(all(e["participants"][0] == profile for e in events))
        self.assertEqual(before, self.event.read_bytes())

    def test_nationality_by_id_survives_results_import(self):
        profile = dict(ggs="playera", nationality={"ja": "日本", "en": "Japan"})
        self.players.write_text(json.dumps([profile]), encoding="utf-8")
        self.cli("patch", "2027-01", "-", patch={"participants": [{"name": "PlayerA"}]})
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results")
        events, people = self.feed()
        self.assertEqual(people[0], profile)
        self.assertEqual(events[0]["participants"][0], profile)
        self.assertEqual(events[0]["results"][0]["playerId"], "playera")
        self.cli("check")

    def test_archive_keeps_old_files_and_sorts_both_histories(self):
        self.players.write_text('[{"name":"Alpha","ggs":"a1"}]', encoding="utf-8")
        source = self.root / "AI profile.txt"
        for day, body in [("2027-02-01", "first"), ("2027-01-10", "older"), ("2027-02-01", "second")]:
            source.write_text(body, encoding="utf-8")
            self.cli("add-document", "a1", day, source)
        self.cli("add-machine", "A1", "2027-02-01", "New CPU")
        self.cli("add-machine", "a1", "2027-01-10", "Old CPU")
        self.cli("check")
        player = self.feed()[1][0]
        self.assertEqual([m["spec"] for m in player["machines"]], ["New CPU", "Old CPU"])
        self.assertEqual([(self.root / d["url"]).read_text(encoding="utf-8") for d in player["documents"]],
                         ["second", "first", "older"])
        before = self.players.read_bytes(), self.output.read_bytes()
        self.cli("add-document", "a1", "2027-02-30", source, fail=True)
        self.cli("add-machine", "unknown", "2027-02-01", "New CPU", fail=True)
        self.assertEqual(before, (self.players.read_bytes(), self.output.read_bytes()))

    def test_invalid_profiles_block_updates_before_writes(self):
        before = self.event.read_bytes(), self.output.read_bytes()
        for players in [[dict(name="A", email="private")], [dict(name="A", document="javascript:alert(1)")],
                        [dict(name="A", ggs="Bot"), dict(name="bot")], [dict(name="A"), dict(name="a")],
                        [dict(name="A", website="javascript:alert(1)")],
                        [dict(ggs="A", nationality="")], [dict(nationality="Japan")],
                        [dict(name="A", nationality={"ja": 42})],
                        [dict(name="A", documents=[dict(date="2027-01-01", url="profiles/a/missing.pdf")])],
                        [dict(name="A", machines=[dict(date="2027-02-29", spec="CPU")])],
                        [dict(name="A", documents=[dict(date=d, url="https://example.org/shared")
                                                   for d in ("2027-01-10", "2027-02-01")])]]:
            self.players.write_text(json.dumps(players), encoding="utf-8")
            self.cli("patch", "2027-01", "-", patch={"minutes": 3}, fail=True)
            self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

    def import_run(self, *flags, fail=False):
        (self.session / "session.json").write_text(json.dumps(self.meta), encoding="utf-8")
        self.cli("import-run", "2027-01", self.session, *flags, fail=fail)

    def test_update_one_event_preserves_other_fields_and_events(self):
        self.cli("new", "2027-02", "--minutes", "3")
        feb = self.data / "2027-02.json"
        before = feb.read_bytes()
        self.cli("patch", "2027-01", "-", patch={"notice": {"ja": "受付開始", "en": "Open"}})
        self.assertEqual(self.load()["minutes"], 1)
        self.assertIn("受付開始", self.output.read_text(encoding="utf-8"))
        self.assertEqual(feb.read_bytes(), before)
        self.cli("new", "2027-01", "--minutes", "2", fail=True)
        self.cli("check")

    def test_preview_and_check_are_read_only(self):
        before = self.output.read_bytes()
        proposal = self.cli("patch", "2027-01", "-", "--dry-run", patch={"minutes": 5})
        self.assertEqual(json.loads(proposal)["minutes"], 5)
        self.assertEqual(self.load()["minutes"], 1)
        self.event.write_text(proposal, encoding="utf-8")
        self.cli("check", fail=True)
        self.assertEqual(before, self.output.read_bytes())
        self.cli("build")
        self.cli("check")

    def test_thread_limit(self):
        self.assertEqual(self.load()["threads"], 8)
        self.cli("new", "2027-02", "--minutes", "1", "--threads", "12")
        self.assertEqual(json.loads((self.data / "2027-02.json").read_bytes())["threads"], 12)
        self.import_run()
        self.assertEqual(self.load()["threads"], 8)

    def test_reject_invalid_or_private_data_before_writing(self):
        before = self.event.read_bytes(), self.output.read_bytes()
        for patch in [{"start": "2027-01-01T19:00"}, {"minutes": 0}, {"id": "other"},
                      {"threads": 0}, {"threads": 1.5}, {"threads": True},
                      {"participants": [{"name": "A", "email": "private"}]},
                      {"participants": [{"name": "A", "document": "javascript:void(0)"}]},
                      {"form": "https://docs.google.com/forms/d/test/edit"},
                      {"start": "2027-01-03T13:00Z", "deadline": "2027-01-04T10:00Z"}]:
            with self.subTest(patch=patch):
                self.cli("patch", "2027-01", "-", patch=patch, fail=True)
                self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

    def test_live_then_final_then_retry(self):
        players = [{"name": "PlayerA", "profile": "紹介", "document": "profiles/a.pdf"}]
        self.cli("patch", "2027-01", "-", patch={"participants": players})
        self.import_run()
        self.assertEqual(self.load()["ggsId"], "31")
        self.assertEqual(self.load()["start"], self.meta["start_jst"])
        self.assertNotIn("youtube", self.load())
        self.assertNotIn("private metadata", self.output.read_text(encoding="utf-8"))
        self.import_run("--require-results", fail=True)
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results", "--public-video")
        event = self.load()
        self.assertEqual(event["youtube"], self.meta["youtube_url"])
        self.assertEqual(event["participants"], players)
        self.assertEqual([r["rank"] for r in event["results"]], [1, 1, 3])
        self.assertEqual(event["results"][0]["average"], 2.5)
        self.assertNotIn("average", event["results"][2])
        before = self.event.read_bytes(), self.output.read_bytes()
        self.import_run()
        self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))
        (self.session / "results.txt").write_text(RESULTS.replace("PlayerA", "Different"), encoding="utf-8")
        self.import_run(fail=True)
        self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

    def test_enrich_existing_results_and_keep_details_on_legacy_retry(self):
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results")
        data = dict(tournament_id="31", bf={"PlayerA": 0.3984, "PlayerB": 0.3984, "PlayerC": 0.5781},
                    byes={}, matchups=[
                        dict(a="PlayerA", b="PlayerB", wins=0, draws=1, losses=0),
                        dict(a="PlayerA", b="PlayerC", wins=1, draws=0, losses=0),
                        dict(a="PlayerC", b="PlayerB", wins=0, draws=0, losses=1)])
        file = self.session / "web-results.json"
        file.write_text(json.dumps(data), encoding="utf-8")
        self.import_run("--require-results")
        before = self.event.read_bytes(), self.output.read_bytes()
        self.assertEqual(self.load()["matchups"], data["matchups"])
        self.assertEqual(self.feed()[0][0]["results"][0]["bf"], 0.3984)
        self.import_run("--require-results")
        file.write_text(json.dumps({**data, "bf": {"PlayerA": 0.1}}), encoding="utf-8")
        self.import_run(fail=True)
        file.unlink()
        self.import_run("--require-results")
        self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

    def test_validate_matchups_and_byes_before_writing(self):
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        file = self.session / "web-results.json"
        before = self.event.read_bytes(), self.output.read_bytes()
        pair = dict(a="PlayerA", b="PlayerB", wins=0, draws=1, losses=0)
        for change in [dict(tournament_id="310"), dict(bf={"Other": 0.5}), dict(bf={"PlayerA": 2}),
                       dict(byes={"PlayerC": 1}), dict(matchups=[pair]), dict(matchups=[pair, pair]),
                       dict(matchups=[pair, {**pair, "a": "PlayerB", "b": "PlayerA"}]),
                       dict(matchups=[{**pair, "a": "Other"}]), dict(matchups=[{**pair, "wins": -1}]),
                       dict(matchups=[{**pair, "a": "PlayerB"}]), dict(private="no")]:
            with self.subTest(change=change):
                file.write_text(json.dumps({"tournament_id": "31", **change}), encoding="utf-8")
                self.import_run("--require-results", fail=True)
                self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

    def test_web_only_import_never_adds_video(self):
        self.meta["mode"] = "web-only"
        self.import_run("--public-video", fail=True)
        self.import_run()
        self.assertEqual(self.load()["ggsId"], "31")
        self.assertNotIn("youtube", self.load())
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results")
        self.assertEqual(len(self.load()["results"]), 3)
        self.assertNotIn("youtube", self.load())
        self.cli("check")

    def test_external_event_cannot_offer_a_local_form(self):
        event = dict(organizer="External", url="https://example.org")
        self.cli("patch", "2027-01", "-", patch={"external": event, "extraSeconds": 20})
        (self.session / "results.txt").write_text(RESULTS, encoding="utf-8")
        self.import_run("--require-results")
        events, people = self.feed()
        self.assertEqual([p["ggs"] for p in people], ["PlayerA", "PlayerB", "PlayerC"])
        self.assertEqual(events[0]["participants"], [])
        self.cli("new", "2027-02", "--minutes", "1")
        self.cli("patch", "2027-02", "-", patch={"results": [
            dict(rank=1, name="PLAYERB", wins=1, draws=0, losses=0),
            dict(rank=2, name="New", wins=0, draws=0, losses=1)]})
        events, people = self.feed()
        self.assertEqual(len(people), 4)
        self.assertEqual(events[0]["results"][1]["playerId"], "PlayerB")
        self.assertEqual(events[1]["results"][0]["playerId"], "PlayerB")
        self.assertEqual(events[1]["results"][1]["playerId"], "New")
        self.cli("patch", "2027-01", "-", patch={"form": "https://forms.gle/example"}, fail=True)
        self.cli("patch", "2027-01", "-", patch={"extraSeconds": -1}, fail=True)
        self.assertIsNone(self.load()["form"])
        self.assertEqual(self.load()["extraSeconds"], 20)

    def test_mismatch_and_incomplete_results_do_not_update_site(self):
        self.cli("patch", "2027-01", "-", patch={"ggsId": "31"})
        before = self.event.read_bytes(), self.output.read_bytes()
        original = self.meta
        for change in [dict(tournament_id="310"), dict(mode="test"), dict(privacy="private"),
                       dict(privacy="unlisted"), dict(start_jst="2027-02-01T10:00:00+09:00")]:
            self.meta = {**original, **change}
            self.import_run(fail=True)
        self.meta = original
        for text in [RESULTS[:-5], RESULTS.replace("31", "310"), RESULTS.replace("1勝", "0勝"), ""]:
            (self.session / "results.txt").write_text(text, encoding="utf-8")
            self.import_run(fail=True)
        self.assertEqual(before, (self.event.read_bytes(), self.output.read_bytes()))

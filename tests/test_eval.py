"""eval/run_eval.py: what is scored, what is refused, with a stand-in for the judge (no model, no phone)."""
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "eval"))
import run_eval as ev  # noqa: E402

CASES = {c["id"]: c for c in json.loads((ROOT / "eval/cases.json").read_text(encoding="utf-8"))}
SONNET = {"model": "claude-sonnet-5-5", "effort": None}
NO_USE = {"input_tokens": 1, "output_tokens": 1, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0}


def reads_numbers(prompt):
    """A judge for tests: the bugs of a finding are the numbers in its title."""
    found = [json.loads(x) for x in prompt.split("</findings>")[0].splitlines()[1:] if x.strip()]
    return {"findings": [{"id": f["id"], "why": "", "bugs": [int(n) for n in re.findall(r"\d+", f.get("title", ""))]}
                         for f in found], "report_only": []}, NO_USE


class Grade(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)

    def run_of(self, case, titles=None, served="claude-sonnet-5-5", **output):
        """The downloaded folder of one persona. titles=None: the agent wrote no report."""
        results = self.dir / "results"
        mine = results / case["persona"]
        mine.mkdir(parents=True, exist_ok=True)
        out = {"type": "result", "subtype": "success", "is_error": False, "duration_ms": 60000, "num_turns": 9,
               "modelUsage": {served: {"inputTokens": 5, "outputTokens": 50}}, **output}
        (results / "agent-output.json").write_text(json.dumps(out))
        (results / "agent-errors.txt").write_text("")
        messages = [
            {"type": "assistant", "version": "2.1.353", "message": {"model": served, "content": [
                {"type": "tool_use", "id": "t1", "name": "Read", "input": {"file_path": "results/anna/01.png"}}]}},
            {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1",
                                                      "content": [{"type": "image", "source": {"data": "AAAA"}}]}]}}]
        (results / "session.jsonl").write_text("\n".join(map(json.dumps, messages)))
        if titles is not None:
            (mine / "report.md").write_text("Report")
            (mine / "findings.json").write_text(json.dumps({"score": 5, "issues": [{"title": t} for t in titles]}))
        return self.dir

    def grade(self, case, *a, ask=reads_numbers, variant=SONNET, **k):
        return ev.grade_run(case, variant, self.run_of(case, *a, **k), ask)

    def test_oracle_and_null_of_every_case(self):
        for case in CASES.values():
            fixed = case["app"] == "demo-app-fixed"
            row, _ = self.grade(case, [f"bug {n}" for n in case["expect"]])
            self.assertEqual(row["grade"], {"completed": 1, **({"false_alarms": 0} if fixed else {"recall": 1.0})}, case["id"])
            row, _ = self.grade(case, [])
            self.assertEqual(row["grade"], {"completed": 1, **({"false_alarms": 0} if fixed else {"recall": 0.0})}, case["id"])

    def test_a_bug_reported_on_the_fixed_app_is_a_false_alarm(self):
        row, _ = self.grade(CASES["anna-fixed"], ["bug 5", "bug 5 again", "bug 9", "something else"])
        self.assertEqual(row["grade"], {"completed": 1, "false_alarms": 2})

    def test_unsure_bugs_are_noted_and_change_nothing(self):
        case = CASES["layla"]
        self.assertEqual(case["unsure"], [4, 7])
        row, _ = self.grade(case, ["bug 7", "bug 1"])
        self.assertEqual(row["grade"]["recall"], 1 / 8)
        self.assertEqual(row["meta"]["unsure_found"], [7])

    def test_an_agent_that_wrote_nothing_scores_zero(self):
        row, _ = self.grade(CASES["anna"], None)
        self.assertEqual(row["grade"], {"completed": 0, "recall": 0.0})

    def refused(self, kind, *a, **k):
        with self.assertRaises(ev.Failed) as e:
            self.grade(CASES["anna"], *a, **k)
        self.assertEqual(e.exception.kind, kind)

    def test_a_run_that_failed_for_another_reason_is_not_a_zero(self):
        self.refused("usage_limit", ["bug 1"], is_error=True, subtype="error", result="You've hit your weekly limit")
        self.refused("model_mismatch", ["bug 1"], served="claude-haiku-5-5")
        self.refused("no_usage", ["bug 1"], modelUsage={})

        def broken(_):
            raise RuntimeError("judge failed: 529")
        self.refused("judge", ["bug 1"], ask=broken)
        self.refused("judge", ["bug 1"], ask=lambda _: ({"findings": [], "report_only": []}, NO_USE))
        with self.assertRaises(ev.Failed) as e:
            ev.grade_run(CASES["anna"], SONNET, self.dir / "nothing", reads_numbers)
        self.assertEqual(e.exception.kind, "no_result")

    def test_a_phone_that_refuses_taps_is_not_a_zero(self):
        folder = self.run_of(CASES["clara"], ["bug 1"])
        session = folder / "results/session.jsonl"
        refusal = {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t",
                                                            "content": "Error: The input was refused. No input was sent."}]}}
        good = session.read_text()
        session.write_text("\n".join([good] + [json.dumps(refusal)] * 2))
        ev.grade_run(CASES["clara"], SONNET, folder, reads_numbers)   # a slip or two is part of the job
        session.write_text("\n".join([good] + [json.dumps(refusal)] * 3))
        with self.assertRaises(ev.Failed) as e:
            ev.grade_run(CASES["clara"], SONNET, folder, reads_numbers)
        self.assertEqual(e.exception.kind, "tool_broken")

    def test_an_invented_quote_gives_nothing(self):
        def quoting(quote):
            return lambda _: ({"findings": [], "report_only": [{"bug": 6, "quote": quote}]}, NO_USE)
        self.assertEqual(ev.judge([], "I added an empty task.", quoting("added an EMPTY task"))["bugs"], {6})
        self.assertEqual(ev.judge([], "All fine.", quoting("added an empty task"))["bugs"], set())

    def test_screenshots_stay_out_of_the_trace(self):
        _, turns = self.grade(CASES["anna"], [])
        self.assertEqual([t["role"] for t in turns], ["tool_call", "tool_result"])
        self.assertEqual(turns[1]["content"], "[screenshot 01.png]")


class Files(unittest.TestCase):
    def test_cases_match_the_personas(self):
        personas = {p["id"]: p for p in json.loads((ROOT / "personas.json").read_text(encoding="utf-8"))}
        for c in CASES.values():
            p = personas[c["persona"]]
            self.assertEqual(p["platform"], c["platform"])
            self.assertFalse(set(c["expect"]) & set(c["unsure"]))
            if 10 in c["expect"]:
                self.assertEqual(p["device"]["theme"], "dark", c["id"])
        self.assertEqual(len(CASES), 26)
        self.assertEqual(sum(len(c["expect"]) for c in CASES.values()), 176)

    def test_the_agents_cannot_reach_the_answers(self):
        text = (ROOT / ".github/workflows/agent-testers.yml").read_text(encoding="utf-8")
        for job in ("\n  android:", "\n  ios:"):
            steps = text.split(job)[1]
            hide = steps.index("rm -rf demo-app demo-app-fixed eval tests")
            self.assertLess(hide, steps.index("run_agent.sh"))

    def test_a_judge_that_is_not_compared(self):
        self.assertNotIn(ev.JUDGE, [v["model"] for v in ev.load("variants.json").values()])

    def test_paired_difference(self):
        mean, low, high, n = ev.paired({"a": .5, "b": .5, "x": 1}, {"a": .7, "b": .7})
        self.assertAlmostEqual(mean, .2)
        self.assertAlmostEqual(low, .2)
        self.assertAlmostEqual(high, .2)
        self.assertEqual(n, 2)


class Effort(unittest.TestCase):
    def source(self, **env):
        script = f'source "{ROOT / "scripts/llm_env.sh"}" || exit 3; echo "${{MODEL-}}|$EFFORT|" ${{EFFORT:+--effort "$EFFORT"}}'
        return subprocess.run(["bash", "-uc", script], env={"PATH": os.environ["PATH"], **env}, capture_output=True, text=True)

    def test_effort_follows_the_model(self):
        self.assertEqual(self.source(MODEL="claude-sonnet-5-6@low").stdout.strip(), "claude-sonnet-5-6|low| --effort low")
        self.assertEqual(self.source(MODEL="sonnet").stdout.strip(), "sonnet||")
        self.assertEqual(self.source().returncode, 0)
        self.assertEqual(self.source(MODEL="sonnet@lots").returncode, 3)

    def test_a_provider_keeps_its_own_at_sign(self):
        out = self.source(MODEL="vendor/m@2026", LLM_BASE_URL="https://openrouter.ai/api", LLM_API_KEY="k")
        self.assertIn("vendor/m@2026||", out.stdout)


class SaveSession(unittest.TestCase):
    def test_only_the_session_of_the_agent_is_copied(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            (d / "projects/p").mkdir(parents=True)
            (d / "projects/p/abc-1.jsonl").write_text("mine")
            (d / "projects/p/other.jsonl").write_text("private")
            for sid, code in (("abc-1", 0), ("*", 1), ("../p/other", 1)):
                (d / "out.json").write_text(json.dumps({"session_id": sid}))
                (d / "copy").unlink(missing_ok=True)
                done = subprocess.run([sys.executable, str(ROOT / "scripts/save_session.py"), str(d / "out.json"), str(d / "copy")],
                                      env={**os.environ, "CLAUDE_CONFIG_DIR": str(d)}, capture_output=True, text=True)
                self.assertEqual(done.returncode, code, sid)
                self.assertEqual((d / "copy").exists(), code == 0)
                self.assertNotIn("private", done.stdout)


if __name__ == "__main__":
    unittest.main()

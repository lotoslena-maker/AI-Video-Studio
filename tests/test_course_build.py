"""Scientific-data and portable-bundle regressions; no browser or video."""
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("course_builder", ROOT / "scripts/build_course_pilot.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class CourseBuildTests(unittest.TestCase):
    def test_exercise_and_all_recorded_sample_errors_are_consistent(self):
        bundle = builder.load_bundle()
        practice = bundle["lesson"]["practice"]
        calculated = sum((a-b)**2 for a,b in zip(practice["input"],practice["reconstruction"])) / 4
        self.assertAlmostEqual(calculated, 0.015625, places=12)
        for cp in bundle["demo"]["checkpoints"]:
            self.assertAlmostEqual(builder.mse(bundle["demo"]["input"],cp["reconstruction"]),cp["sample_mse"],delta=1e-6)

    def test_inconsistent_recorded_or_exercise_numbers_are_rejected(self):
        bundle = builder.load_bundle()
        demo = deepcopy(bundle["demo"]); demo["checkpoints"][3]["sample_mse"] += 0.1
        with self.assertRaisesRegex(ValueError,"sample MSE"):
            builder.validate_demo(demo)
        lesson = deepcopy(bundle["lesson"]); lesson["practice"]["expected_mse"] = 0.9
        with self.assertRaisesRegex(ValueError,"Exercise MSE"):
            builder.validate_lesson(lesson)
        lesson = deepcopy(bundle["lesson"]); lesson["questions"][0]["correct_choice"] = "absent"
        with self.assertRaisesRegex(ValueError,"Correct answer"):
            builder.validate_lesson(lesson)

    def test_inline_data_cannot_close_script_and_preserves_text(self):
        raw = {"example":"</script><script>alert(1)</script>&\u2028Текст"}
        rendered = builder.script_data(raw)
        self.assertNotIn("</script",rendered)
        value = rendered.split("globalThis.AVSCourseData = ",1)[1].rstrip("\n;")
        self.assertEqual(json.loads(value),raw)

    def test_generated_data_matches_the_authoritative_json_files(self):
        expected = builder.script_data(builder.load_bundle())
        self.assertEqual((ROOT / "docs/learn/data.js").read_text(encoding="utf-8"), expected)


if __name__ == "__main__":
    unittest.main()

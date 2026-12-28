"""Independent build, data-integrity and offline-portability checks; no video or browser."""
import copy
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_course_catalog as builder
import build_course_pilot as ae


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets, self.links, self.ids, self.scripts = [], [], [], 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.append(attrs["id"])
        if tag == "script":
            self.scripts += 1
        if tag == "script" and "src" in attrs:
            self.assets.append(attrs["src"])
        if tag == "link" and attrs.get("rel") == "stylesheet":
            self.assets.append(attrs["href"])
        if tag == "a" and "href" in attrs:
            self.links.append(attrs["href"])


class CourseCatalogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bundle = builder.load_bundle()
        cls.autoencoder = ae.load_bundle()

    def test_known_math_and_signed_fixed_practice(self):
        demo = self.bundle["demo"]
        self.assertEqual(builder.cross_correlate(demo["input"], demo["kernel"]), [[3, 1, -3], [3, 0, -3], [3, -1, -3]])
        self.assertEqual(builder.max_pool([[3, 1, 0], [3, 0, 0], [3, 0, 0]]), [[3, 1], [3, 0]])
        self.assertEqual(self.bundle["lesson"]["practice"]["expected_value"], -3)

    def test_corrupt_expected_or_practice_data_is_rejected(self):
        for mutation in (lambda d: d["expected"]["convolution"][1].__setitem__(1, 1),
                         lambda d: d["expected"]["relu"][0].__setitem__(1, True),
                         lambda d: d["input"][0].__setitem__(0, float("nan")),
                         lambda d: d["defaults"].__setitem__("padding", False)):
            demo = copy.deepcopy(self.bundle["demo"])
            mutation(demo)
            with self.assertRaises(ValueError):
                builder.validate_demo(demo)
        for mutation in (lambda l: l["practice"].__setitem__("expected_value", 3),
                         lambda l: l["practice"]["patch"][0].__setitem__(0, 0),
                         lambda l: l["questions"][0].__setitem__("correct_choice", "missing")):
            lesson = copy.deepcopy(self.bundle["lesson"])
            mutation(lesson)
            with self.assertRaises(ValueError):
                builder.validate_lesson(lesson, self.bundle["demo"])

    def test_generated_files_match_authoritative_sources(self):
        expected = {
            ROOT / "docs/learn/data.js": ae.script_data(self.autoencoder),
            builder.CNN / "data.js": builder.json_script("AVSCNNData", self.bundle),
            builder.CATALOG / "catalog-data.js": builder.json_script("AVSCatalogData", builder.catalog_data(self.autoencoder["lesson"], self.bundle["lesson"])),
        }
        for path, value in expected.items():
            with self.subTest(path=path.name):
                self.assertEqual(path.read_text(encoding="utf-8"), value)

    def test_fractional_demo_is_rejected_even_with_consistent_answers(self):
        demo = copy.deepcopy(self.bundle["demo"])
        demo["input"][0][0] = 0.5
        conv = builder.cross_correlate(demo["input"], demo["kernel"])
        relu = [[max(0, v) for v in row] for row in conv]
        demo["expected"] = {"convolution": conv, "relu": relu, "pool": builder.max_pool(relu)}
        with self.assertRaisesRegex(ValueError, "binary"):
            builder.validate_demo(demo)

    def test_ten_authored_and_source_files_exist(self):
        data = builder.catalog_data(self.autoencoder["lesson"], self.bundle["lesson"])
        lessons = [l for m in data["modules"] for l in m["lessons"]]
        self.assertEqual(sum(l["status"] == "authored" for l in lessons), 10)
        self.assertEqual(sum(l["status"] == "planned" for l in lessons), 0)
        self.assertEqual(len({l["lesson"]["id"] for l in lessons if "lesson" in l}), 10)
        self.assertTrue({"autoencoder-foundations", "cnn-foundations"}.issubset({l["lesson"]["id"] for l in lessons}))
        manifest = json.loads((ROOT / "courses/ai_foundations/course.json").read_text(encoding="utf-8"))
        for m in manifest["modules"]:
            for l in m["lessons"]:
                if l["status"] == "authored":
                    for field in ("lesson_file", "teacher_notes_file", "data_file"):
                        self.assertTrue((ROOT / "courses/ai_foundations" / l[field]).resolve().is_file(), (l["id"], field))
                    self.assertEqual(l["video"]["status"], "not_rendered")

    def test_bundle_navigation_and_assets_resolve_without_duplicate_ids(self):
        for rel in ("docs/course/index.html", "docs/learn/index.html", "docs/learn/cnn/index.html", "docs/learn/labs/index.html"):
            page = ROOT / rel
            parser = Links()
            parser.feed(page.read_text(encoding="utf-8"))
            self.assertEqual(len(parser.ids), len(set(parser.ids)), rel)
            for link in parser.assets + parser.links:
                if not link.startswith(("https:", "http:", "#")):
                    self.assertTrue((page.parent / urlsplit(link).path).resolve().is_file(), (rel, link))
        ae_html = (ROOT / "docs/learn/index.html").read_text(encoding="utf-8")
        self.assertIn('href="../course/index.html"', ae_html)
        self.assertIn('href="cnn/index.html"', ae_html)

    def test_single_html_lessons_have_no_external_runtime_assets(self):
        for html, scripts in ((builder.portable_html(), 4), (ae.portable_html(), 3)):
            parser = Links()
            parser.feed(html)
            self.assertEqual(parser.assets, [])
            self.assertEqual(parser.scripts, scripts)
            self.assertTrue(all(link.startswith(("https://", "#")) for link in parser.links))
            self.assertNotIn('href="cnn/index.html"', html)
            self.assertNotIn('href="../../course/index.html"', html)

    def test_script_data_cannot_close_script_element(self):
        value = {"text": "</script><script>alert('x')</script>&\u2028\u2029"}
        js = builder.json_script("AVSCNNData", value)
        self.assertNotIn("</script", js)
        self.assertNotIn("<script", js)
        payload = js.split(" = ", 1)[1].removesuffix(";\n")
        self.assertEqual(json.loads(payload), value)


if __name__ == "__main__":
    unittest.main()

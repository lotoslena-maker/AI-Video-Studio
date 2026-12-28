"""Validate and bundle the two offline lessons. Standard library; no network or media rendering."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

import build_course_pilot as ae

ROOT = Path(__file__).resolve().parents[1]
CNN = ROOT / "docs/learn/cnn"
CATALOG = ROOT / "docs/course"
require, number, plain_text = ae.require, ae.number, ae.plain_text


def matrix(value, rows, cols, label, low=-1000, high=1000):
    require(isinstance(value, list) and len(value) == rows, label + " rows")
    require(all(isinstance(row, list) and len(row) == cols for row in value), label + " columns")
    require(all(number(v) and low <= v <= high for row in value for v in row), label + " values")


def cross_correlate(x, kernel, stride=1, padding=0, bias=0):
    """One channel, dilation 1, zero padding, no kernel reversal."""
    h, w = len(x), len(x[0])
    kh, kw = len(kernel), len(kernel[0])
    oh, ow = (h + 2 * padding - kh) // stride + 1, (w + 2 * padding - kw) // stride + 1
    return [[bias + sum(
        (x[r * stride + i - padding][c * stride + j - padding]
         if 0 <= r * stride + i - padding < h and 0 <= c * stride + j - padding < w else 0)
        * kernel[i][j] for i in range(kh) for j in range(kw))
        for c in range(ow)] for r in range(oh)]


def max_pool(x, size=2, stride=1):
    return [[max(x[r + i][c + j] for i in range(size) for j in range(size))
             for c in range(0, len(x[0]) - size + 1, stride)]
            for r in range(0, len(x) - size + 1, stride)]


def validate_demo(d):
    require(isinstance(d, dict) and d.get("schema") == "avs.cnn-demo/1", "CNN demo schema")
    matrix(d.get("input"), 5, 5, "Input", 0, 1)
    require(all(v in (0, 1) for row in d["input"] for v in row), "Input must be binary")
    matrix(d.get("kernel"), 3, 3, "Kernel", -9, 9)
    require(number(d.get("bias")) and d["bias"] == 0, "Demo bias must be zero")
    require(d.get("defaults") == {"stride": 1, "padding": 0, "pool_size": 2, "pool_stride": 1}, "Demo defaults")
    require(all(type(v) is int for v in d["defaults"].values()), "Integer demo settings")
    conv = cross_correlate(d["input"], d["kernel"])
    relu = [[max(0, v) for v in row] for row in conv]
    expected = {"convolution": conv, "relu": relu, "pool": max_pool(relu)}
    require(isinstance(d.get("expected"), dict), "Expected matrices")
    for key, value in expected.items():
        matrix(d["expected"].get(key), len(value), len(value[0]), "Expected " + key)
    require(d.get("expected") == expected, "Recorded CNN answers disagree with independent arithmetic")
    return d


def validate_lesson(l, demo):
    require(isinstance(l, dict) and l.get("schema") == "avs.lesson/1", "Lesson schema")
    require(l.get("id") == "cnn-foundations" and type(l.get("version")) is int and l["version"] == 1, "CNN lesson identity")
    require(l.get("language") == "uk" and type(l.get("minutes")) is int and 1 <= l["minutes"] <= 120, "Lesson language/time")
    for k in ("title", "subtitle"):
        plain_text(l.get(k), k)
    require(isinstance(l.get("outcomes"), list) and len(l["outcomes"]) >= 2, "Outcomes")
    for item in l["outcomes"]:
        plain_text(item, "Outcome")
    for group, fields in (("predict", ("prompt", "hint")), ("reflection", ("prompt",))):
        require(isinstance(l.get(group), dict), group)
        for k in fields:
            plain_text(l[group].get(k), group + " " + k)
    rubric = l["reflection"].get("rubric")
    require(isinstance(rubric, list) and len(rubric) >= 3, "Reflection rubric")
    for item in rubric:
        plain_text(item, "Rubric")
    stages = l.get("explore", {}).get("stages")
    require(isinstance(stages, list) and len(stages) == 6, "Six exploration stages required")
    plain_text(l["explore"].get("intro"), "Explore intro")
    for stage in stages:
        require(isinstance(stage, dict), "Stage")
        for k in ("title", "body", "takeaway"):
            plain_text(stage.get(k), "Stage " + k)
    p = l.get("practice")
    require(isinstance(p, dict) and p.get("kind") == "dot_product", "Practice kind")
    matrix(p.get("patch"), 3, 3, "Practice patch", 0, 1)
    matrix(p.get("kernel"), 3, 3, "Practice kernel", -9, 9)
    require(p["patch"] == [row[2:5] for row in demo["input"][:3]], "Practice must use fixed top-right valid window")
    require(p["kernel"] == demo["kernel"] and number(p.get("bias")) and p["bias"] == 0, "Practice kernel/bias")
    expected = sum(a * b for xr, kr in zip(p["patch"], p["kernel"]) for a, b in zip(xr, kr))
    require(number(p.get("expected_value")) and p["expected_value"] == expected, "Practice answer disagrees with its patch")
    require(number(p.get("tolerance")) and 0 < p["tolerance"] <= 0.001, "Practice tolerance")
    require(p.get("answer_min") == -1000 and p.get("answer_max") == 1000, "Practice bounds")
    for k in ("prompt", "hint", "feedback_correct", "feedback_incorrect", "python"):
        plain_text(p.get(k), "Practice " + k)
    qs = l.get("questions")
    require(isinstance(qs, list) and len(qs) == 3, "Three questions required")
    ids = set()
    for q in qs:
        require(isinstance(q, dict) and isinstance(q.get("id"), str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,30}", q["id"]) and q["id"] not in ids, "Question id")
        ids.add(q["id"])
        plain_text(q.get("prompt"), "Question")
        choices = q.get("choices")
        require(isinstance(choices, list) and len(choices) == 3, "Three choices required")
        keys = set()
        for choice in choices:
            require(isinstance(choice, dict) and isinstance(choice.get("id"), str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,30}", choice["id"]) and choice["id"] not in keys, "Choice id")
            keys.add(choice["id"])
            for k in ("text", "feedback"):
                plain_text(choice.get(k), "Choice " + k)
        require(q.get("correct_choice") in keys, "Question answer key")
    require(isinstance(l.get("sources"), list) and len(l["sources"]) >= 2, "Primary sources")
    for source in l["sources"]:
        plain_text(source.get("label"), "Source label")
        require(isinstance(source.get("url"), str) and (source["url"] == "demo-data.json" or source["url"].startswith("https://docs.pytorch.org/")), "Source URL")
    return l


def json_script(name, value):
    encoded = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)
    for char, replacement in (("&", "\\u0026"), ("<", "\\u003c"), (">", "\\u003e"), ("\u2028", "\\u2028"), ("\u2029", "\\u2029")):
        encoded = encoded.replace(char, replacement)
    return "/* Generated from source JSON. Run scripts/build_course_catalog.py. */\nglobalThis." + name + " = " + encoded + ";\n"


def load_bundle():
    demo = validate_demo(json.loads((CNN / "demo-data.json").read_text(encoding="utf-8")))
    lesson = validate_lesson(json.loads((CNN / "lesson-data.json").read_text(encoding="utf-8")), demo)
    return {"lesson": lesson, "demo": demo}


def catalog_data(ae_lesson, cnn_lesson, labs=None):
    course = json.loads((ROOT / "courses/ai_foundations/course.json").read_text(encoding="utf-8"))
    require(course.get("schema") == "avs.course/1" and course.get("id") == "ai_foundations", "Course schema")
    available = {"autoencoder_worked": ("../learn/index.html", ae_lesson), "cnn_features": ("../learn/cnn/index.html", cnn_lesson)}
    if labs is None:
        source = ROOT / "docs/learn/labs/lessons.json"
        labs = json.loads(source.read_text(encoding="utf-8"))["lessons"] if source.is_file() else []
    for entry in labs:
        available[entry["course_id"]] = ("../learn/labs/index.html?lesson=" + entry["course_id"], entry["lesson"])
    modules, ids, count = [], set(), 0
    for module in course["modules"]:
        lessons = []
        for item in module["lessons"]:
            require(item["id"] not in ids, "Duplicate course lesson")
            ids.add(item["id"])
            out = {"id": item["id"], "title": item["title"], "status": item["status"]}
            if item["id"] in available:
                href, lesson = available[item["id"]]
                require(item["status"] == "authored" and item["player"]["lesson_id"] == lesson["id"], "Available lesson metadata")
                require((ROOT / "docs/course" / urlsplit(href).path).resolve().is_file(), "Missing lesson page")
                out.update(href=href, lesson=lesson, minutes=lesson["minutes"])
                count += 1
            else:
                require(item["status"] == "planned", "Unimplemented lesson must remain planned")
            lessons.append(out)
        modules.append({"id": module["id"], "title": module["title"], "outcome": module["outcome"], "lessons": lessons})
    require(count == len(available) and len(ids) == 10, "Course availability disagrees with its sources")
    return {"schema": "avs.catalog/1", "course_id": course["id"], "title": course["title"], "modules": modules}


def portable_html():
    html = (CNN / "index.html").read_text(encoding="utf-8")
    for rel in ("../course.css", "cnn.css"):
        css = (CNN / rel).read_text(encoding="utf-8")
        html, n = re.subn(r'<link\b[^>]*href=[\"\']' + re.escape(rel) + r'[\"\'][^>]*>', lambda _: "<style>\n" + css + "\n</style>", html)
        require(n == 1, "Expected CSS asset " + rel)
    for rel in ("../course-core.js", "cnn-core.js", "data.js", "cnn-ui.js"):
        script = (CNN / rel).read_text(encoding="utf-8").replace("</script", "<\\/script")
        html, n = re.subn(r'<script\b[^>]*src=[\"\']' + re.escape(rel) + r'[\"\'][^>]*>\s*</script>', lambda _: "<script>\n" + script + "\n</script>", html)
        require(n == 1, "Expected JS asset " + rel)
    html, n = re.subn(r'<a\b[^>]*href=[\"\']\.\./\.\./course/index\.html[\"\'][^>]*>.*?</a>', '<span>Каталог — у повному пакеті курсу</span>', html, flags=re.S)
    require(n >= 1, "Catalog link missing")
    html = html.replace('href="../index.html"', 'href="https://lotoslena-maker.github.io/AI-Video-Studio/learn/"')
    html = html.replace('href="../../index.html"', 'href="https://lotoslena-maker.github.io/AI-Video-Studio/"')
    html = re.sub(r'<a\b[^>]*href="\.\./labs/index\.html\?lesson=rnn_sequence"[^>]*>.*?</a>', '<span>Наступні уроки — у повному пакеті</span>', html)
    require(not re.search(r'<(?:script[^>]+src|link[^>]+href)\s*=', html), "Portable lesson has external runtime assets")
    return html


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Read-only check of generated files")
    parser.add_argument("--standalone-cnn", type=Path, help="Write one self-contained CNN HTML")
    args = parser.parse_args(argv)
    if (ROOT / "docs/learn/labs/lessons.json").is_file():
        from build_platform import build
        build(check=args.check)
        if args.standalone_cnn:
            args.standalone_cnn.parent.mkdir(parents=True, exist_ok=True)
            args.standalone_cnn.write_text(portable_html(), encoding="utf-8")
        return
    bundle, autoencoder = load_bundle(), ae.load_bundle()
    targets = {
        ROOT / "docs/learn/data.js": ae.script_data(autoencoder),
        CNN / "data.js": json_script("AVSCNNData", bundle),
        CATALOG / "catalog-data.js": json_script("AVSCatalogData", catalog_data(autoencoder["lesson"], bundle["lesson"])),
    }
    for target, content in targets.items():
        if args.check:
            require(target.is_file() and target.read_text(encoding="utf-8") == content, str(target.relative_to(ROOT)) + " is stale")
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content, encoding="utf-8")
    if args.standalone_cnn:
        args.standalone_cnn.parent.mkdir(parents=True, exist_ok=True)
        args.standalone_cnn.write_text(portable_html(), encoding="utf-8")
    print(json.dumps({"lessons": 2, "planned": 8, "generated_files_checked": 3, "standalone": str(args.standalone_cnn) if args.standalone_cnn else None, "video_encoded": False}, ensure_ascii=False))


if __name__ == "__main__":
    main()

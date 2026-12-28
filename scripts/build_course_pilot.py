"""Build a portable recorded-data lesson using Python's standard library only.

This script never renders video, trains a model, opens a browser or uses a network.
Run from any working directory. Source lesson/demo JSON stays authoritative.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
LEARN = ROOT / "docs" / "learn"


def number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def plain_text(value, label):
    require(isinstance(value, str) and bool(value.strip()) and len(value) <= 8000, label)
    require(not any(0xD800 <= ord(c) <= 0xDFFF or c == "\0" for c in value), label)


def validate_lesson(lesson):
    require(isinstance(lesson, dict), "Lesson must be an object")
    require(lesson.get("schema") == "avs.lesson/1", "Unsupported lesson schema")
    require(lesson.get("id") == "autoencoder-foundations", "Unexpected pilot lesson id")
    require(type(lesson.get("version")) is int and lesson["version"] == 1, "Unsupported lesson version")
    require(lesson.get("language") == "uk", "Expected Ukrainian lesson")
    require(type(lesson.get("minutes")) is int and 1 <= lesson["minutes"] <= 120, "Lesson time estimate")
    for field in ("title", "subtitle"):
        plain_text(lesson.get(field), field)
    require(isinstance(lesson.get("outcomes"), list) and lesson["outcomes"], "Outcomes required")
    for value in lesson["outcomes"]:
        plain_text(value, "Outcome")
    for field in ("prompt", "hint"):
        plain_text(lesson["predict"][field], "Prediction " + field)
    stages = lesson["explore"]["stages"]
    require(isinstance(stages, list) and len(stages) == 6, "Six stages required")
    plain_text(lesson["explore"]["intro"], "Explore introduction")
    for stage in stages:
        for field in ("title", "body", "takeaway"):
            plain_text(stage.get(field), "Stage " + field)
    practice = lesson["practice"]
    x, restored = practice["input"], practice["reconstruction"]
    require(isinstance(x, list) and isinstance(restored, list) and len(x) == len(restored) == 4, "Four-pixel exercise required")
    require(all(number(v) and 0 <= v <= 1 for v in x + restored), "Exercise pixel range")
    expected = sum((a - b) ** 2 for a, b in zip(x, restored)) / len(x)
    require(number(practice["expected_mse"]) and abs(expected - practice["expected_mse"]) <= 1e-12, "Exercise MSE disagrees with its data")
    require(number(practice["tolerance"]) and 0 < practice["tolerance"] <= 1e-4, "Exercise tolerance")
    for field in ("prompt", "hint", "feedback_correct", "feedback_incorrect", "python"):
        plain_text(practice.get(field), "Practice " + field)
    questions = lesson["questions"]
    require(isinstance(questions, list) and len(questions) == 3, "Three questions required")
    ids = set()
    for question in questions:
        plain_text(question.get("id"), "Question id")
        require(question["id"] not in ids, "Duplicate question id")
        ids.add(question["id"])
        plain_text(question.get("prompt"), "Question prompt")
        choices = question["choices"]
        require(isinstance(choices, list) and len(choices) == 3, "Three choices required")
        choices_ids = set()
        for choice in choices:
            for field in ("id", "text", "feedback"):
                plain_text(choice.get(field), "Choice " + field)
            require(choice["id"] not in choices_ids, "Duplicate choice id")
            choices_ids.add(choice["id"])
        require(question["correct_choice"] in choices_ids, "Correct answer absent from choices")
    plain_text(lesson["reflection"]["prompt"], "Reflection prompt")
    require(isinstance(lesson["reflection"]["rubric"], list) and len(lesson["reflection"]["rubric"]) == 3, "Reflection rubric requires three criteria")
    for value in lesson["reflection"]["rubric"]:
        plain_text(value, "Reflection criterion")


def matrix(values):
    return isinstance(values, list) and len(values) == 16 and all(
        isinstance(row, list) and len(row) == 16 and all(number(v) and 0 <= v <= 1 for v in row)
        for row in values
    )


def mse(first, second):
    return sum((a - b) ** 2 for xs, ys in zip(first, second) for a, b in zip(xs, ys)) / 256


def validate_demo(demo):
    require(isinstance(demo, dict) and matrix(demo.get("input")) and matrix(demo.get("reconstruction")), "16x16 demo matrices required")
    require(number(demo.get("sample_mse")) and abs(mse(demo["input"], demo["reconstruction"]) - demo["sample_mse"]) < 1e-6, "Recorded final sample MSE disagrees")
    require(isinstance(demo.get("latent"), list) and len(demo["latent"]) == 8 and all(number(v) for v in demo["latent"]), "Eight latent values required")
    require(isinstance(demo.get("encoder_hidden"), list) and len(demo["encoder_hidden"]) == 64 and all(number(v) and -1 <= v <= 1 for v in demo["encoder_hidden"]), "64 tanh activations required")
    previous = -1
    checkpoints = demo.get("checkpoints")
    require(isinstance(checkpoints, list) and len(checkpoints) >= 2, "Recorded checkpoints required")
    for cp in checkpoints:
        require(type(cp.get("step")) is int and cp["step"] > previous, "Checkpoint steps must increase")
        previous = cp["step"]
        require(matrix(cp.get("reconstruction")), "Checkpoint reconstruction")
        require(number(cp.get("sample_mse")) and abs(mse(demo["input"], cp["reconstruction"]) - cp["sample_mse"]) < 1e-6, "Recorded checkpoint sample MSE disagrees")
        require(number(cp.get("loss")) and cp["loss"] >= 0, "Recorded train MSE")
    require(checkpoints[-1]["reconstruction"] == demo["reconstruction"], "Final reconstruction mismatch")
    require(number(demo.get("train_mse_final")) and abs(checkpoints[-1]["loss"] - demo["train_mse_final"]) < 1e-6, "Final training MSE mismatch")
    require(number(demo.get("validation_mse_final")) and demo["validation_mse_final"] >= 0, "Validation MSE")


def script_data(bundle):
    encoded = json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    for char, escaped in (("&", "\\u0026"), ("<", "\\u003c"), (">", "\\u003e"), ("\u2028", "\\u2028"), ("\u2029", "\\u2029")):
        encoded = encoded.replace(char, escaped)
    return "/* Generated from lesson-data.json and autoencoder-demo.json. */\nglobalThis.AVSCourseData = " + encoded + ";\n"


def load_bundle():
    lesson = json.loads((LEARN / "lesson-data.json").read_text(encoding="utf-8"))
    demo = json.loads((ROOT / "docs/data/autoencoder-demo.json").read_text(encoding="utf-8"))
    validate_lesson(lesson)
    validate_demo(demo)
    return {"lesson": lesson, "demo": demo}


def portable_html():
    html = (LEARN / "index.html").read_text(encoding="utf-8")
    def inline_script(match):
        name = match.group(1)
        require(name in {"data.js", "course-core.js", "course-ui.js"}, "Unexpected external script")
        return "<script>\n" + (LEARN / name).read_text(encoding="utf-8").replace("</script", "<\\/script") + "\n</script>"
    html, scripts = re.subn(r'<script\s+src=["\']([^"\']+)["\']\s*(?:defer\s*)?></script>', inline_script, html)
    require(scripts == 3, "Expected exactly three local script assets")
    css = (LEARN / "course.css").read_text(encoding="utf-8")
    html, styles = re.subn(r'<link\s+rel=["\']stylesheet["\']\s+href=["\']course\.css["\']\s*/?>', lambda _: "<style>\n" + css + "\n</style>", html)
    require(styles == 1, "Expected one local stylesheet")
    html = html.replace('href="../index.html"', 'href="https://lotoslena-maker.github.io/AI-Video-Studio/"')
    html = re.sub(r'<a href="\.\./course/index\.html">.*?</a>', '<span>Каталог — у повному пакеті курсу</span>', html)
    html = re.sub(r'<a href="cnn/index\.html">.*?</a>', '<span>Другий урок CNN — окремий HTML у пакеті</span>', html)
    return html


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check generated data without changing it")
    parser.add_argument("--standalone", type=Path, help="Write one portable HTML file; no browser or video")
    args = parser.parse_args(argv)
    bundle = load_bundle()
    generated = script_data(bundle)
    target = LEARN / "data.js"
    if args.check:
        require(target.is_file() and target.read_text(encoding="utf-8") == generated, "data.js is stale; run the builder")
    else:
        target.write_text(generated, encoding="utf-8")
    if args.standalone:
        args.standalone.parent.mkdir(parents=True, exist_ok=True)
        args.standalone.write_text(portable_html(), encoding="utf-8")
    print(json.dumps({"lesson": bundle["lesson"]["id"], "stages": 6, "questions": 3,
                      "data_checked": True, "standalone": str(args.standalone) if args.standalone else None,
                      "video_encoded": False}, ensure_ascii=False))


if __name__ == "__main__":
    main()

"""Build the ten-lesson static course without network, dependencies, model training or video."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import re

import build_course_catalog as cnn
import build_course_pilot as ae

ROOT = Path(__file__).resolve().parents[1]
LABS = ROOT / "docs/learn/labs"
require, number = ae.require, ae.number


def text(value, label, maximum=2000):
    ae.plain_text(value, label)
    require(len(value) <= maximum, label + " length")

TOPICS = {
    "rnn_sequence": ("rnn-foundations", "rnn", "rnn_step"),
    "transformer_attention": ("attention-foundations", "attention", "dot_product"),
    "llm_limits": ("llm-foundations", "llm", "uniform_probability"),
    "rag_evidence": ("rag-foundations", "rag", "overlap"),
    "mcp_tools": ("mcp-foundations", "mcp", "mean"),
    "agent_control": ("agent-foundations", "agent", "remaining_budget"),
    "rl_feedback": ("rl-foundations", "rl", "td_target"),
    "dqn_target": ("dqn-foundations", "dqn", "dqn_target"),
}


def exact(value, keys, label):
    require(isinstance(value, dict) and set(value) == set(keys), label + " fields")


def bounded(value, label, low=-1e6, high=1e6):
    require(number(value) and low <= value <= high, label + " numeric bounds")
    return value


def vector(value, label, size=None):
    require(isinstance(value, list) and 1 <= len(value) <= 32 and (size is None or len(value) == size), label + " size")
    for v in value:
        bounded(v, label)
    return value


def tokens(value, label):
    require(isinstance(value, list) and 1 <= len(value) <= 32 and all(isinstance(v, str) for v in value) and len(set(value)) == len(value), label + " unique tokens")
    for v in value:
        text(v, label)
        require(len(v) <= 80, label + " length")
    return value


def practice_answer(practice):
    p, calc = practice["parameters"], practice["calculator"]
    if calc == "rnn_step":
        exact(p, ("previous", "input", "weight"), "RNN exercise")
        return bounded(p["weight"], "Weight", -1, 1) * bounded(p["previous"], "Previous") + bounded(p["input"], "Input")
    if calc == "dot_product":
        exact(p, ("a", "b"), "Dot exercise")
        a, b = vector(p["a"], "a"), vector(p["b"], "b")
        require(len(a) == len(b), "Dot dimensions")
        return sum(x * y for x, y in zip(a, b))
    if calc == "uniform_probability":
        exact(p, ("count",), "Uniform exercise")
        require(type(p["count"]) is int and 1 <= p["count"] <= 1000, "Uniform count")
        return 1 / p["count"]
    if calc == "overlap":
        exact(p, ("query", "document"), "Overlap exercise")
        q, d = tokens(p["query"], "Query"), tokens(p["document"], "Document")
        return len(set(q) & set(d)) / len(q)
    if calc == "mean":
        exact(p, ("values",), "Mean exercise")
        values = vector(p["values"], "Values")
        return sum(values) / len(values)
    if calc == "remaining_budget":
        exact(p, ("budget", "spent"), "Budget exercise")
        require(type(p["budget"]) is int and type(p["spent"]) is int and 0 <= p["spent"] <= p["budget"] <= 100, "Budget bounds")
        return p["budget"] - p["spent"]
    if calc in ("td_target", "dqn_target"):
        k = "next_value" if calc == "td_target" else "next_q"
        exact(p, ("reward", "gamma", k, "terminal"), "TD exercise")
        reward, gamma = bounded(p["reward"], "Reward"), bounded(p["gamma"], "Gamma", 0, 1)
        require(type(p["terminal"]) is bool, "Terminal flag")
        future = bounded(p[k], "Next value") if k == "next_value" else max(vector(p[k], "Next Q"))
        return reward if p["terminal"] else reward + gamma * future
    raise ValueError("Unknown practice calculator")


def validate_demo(demo, kind):
    exact(demo, ("schema", "kind", "parameters"), "Demo")
    require(demo["schema"] == "avs.lab-demo/1" and demo["kind"] == kind, "Demo identity")
    p = demo["parameters"]
    if kind == "rnn":
        exact(p, ("sequence", "initial", "weight"), "RNN demo")
        vector(p["sequence"], "Sequence", 4)
        require(all(0 <= v <= 2 for v in p["sequence"]), "RNN inputs")
        require(p["sequence"][-1] in (0, 1, 2), "Initial RNN control must be 0, 1 or 2")
        bounded(p["initial"], "Initial", -1000, 1000)
        bounded(p["weight"], "Weight", -1, 1)
    elif kind == "attention":
        exact(p, ("query", "keys", "values"), "Attention demo")
        vector(p["query"], "Query", 2)
        for k in ("keys", "values"):
            require(isinstance(p[k], list) and len(p[k]) == 3, "Attention rows")
            for row in p[k]:
                vector(row, k, 2)
                require(all(abs(v) <= 10 for v in row), "Attention values")
    elif kind == "llm":
        exact(p, ("tokens", "logits"), "LLM demo")
        tokens(p["tokens"], "Tokens")
        vector(p["logits"], "Logits", 3)
        require(len(p["tokens"]) == 3 and all(abs(v) <= 100 for v in p["logits"]), "LLM bounds")
    elif kind == "rag":
        exact(p, ("query_tokens", "documents"), "RAG demo")
        tokens(p["query_tokens"], "Query")
        require(isinstance(p["documents"], list) and len(p["documents"]) == 3, "Three source cards")
        ids = set()
        for d in p["documents"]:
            exact(d, ("id", "title", "tokens", "text"), "Source card")
            for k in ("id", "title", "text"):
                text(d[k], "Source " + k)
            require(re.fullmatch(r"[A-Z]", d["id"]) and len(d["title"].encode('utf-16-le')) // 2 <= 200 and len(d["text"].encode('utf-16-le')) // 2 <= 2000, "Source card identifier/text bounds")
            require(d["id"] not in ids, "Duplicate source")
            ids.add(d["id"])
            tokens(d["tokens"], "Document")
    elif kind == "mcp":
        exact(p, ("groups",), "MCP demo")
        exact(p["groups"], ("A", "B"), "Groups")
        for group in p["groups"].values():
            vector(group, "Group")
    elif kind == "agent":
        exact(p, ("budget", "outcomes"), "Agent demo")
        require(type(p["budget"]) is int and 1 <= p["budget"] <= 10, "Bounded agent budget")
        require(isinstance(p["outcomes"], list) and 1 <= len(p["outcomes"]) <= 10 and all(v in ("retry", "success") for v in p["outcomes"]), "Agent outcomes")
    elif kind == "rl":
        exact(p, ("actions", "gamma"), "RL demo")
        bounded(p["gamma"], "Gamma", 0, 1)
        require(p["gamma"] in (0, 0.5, 0.9), "Initial RL gamma is not a supported control")
        require(isinstance(p["actions"], list) and len(p["actions"]) == 2, "Two actions")
        for action in p["actions"]:
            exact(action, ("name", "reward", "next_value"), "Action")
            text(action["name"], "Action name")
            require(len(action["name"].encode('utf-16-le')) // 2 <= 100, "Action name length")
            bounded(action["reward"], "Reward")
            bounded(action["next_value"], "Next value")
    elif kind == "dqn":
        exact(p, ("reward", "gamma", "next_q", "prediction", "terminal"), "DQN demo")
        bounded(p["reward"], "Reward")
        bounded(p["gamma"], "Gamma", 0, 1)
        vector(p["next_q"], "Next Q", 2)
        bounded(p["prediction"], "Prediction")
        require(type(p["terminal"]) is bool, "Terminal flag")


def validate_lesson(lesson, expected_id, calculator):
    require(isinstance(lesson, dict) and lesson.get("schema") == "avs.lesson/1", "Lesson schema")
    require(lesson.get("id") == expected_id and type(lesson.get("version")) is int and lesson["version"] == 1, "Lesson identity")
    require(lesson.get("language") == "uk" and type(lesson.get("minutes")) is int and 1 <= lesson["minutes"] <= 120, "Language/time")
    for k in ("title", "subtitle"):
        text(lesson.get(k), k, 300 if k == "title" else 2000)
    require(isinstance(lesson.get("outcomes"), list) and 2 <= len(lesson["outcomes"]) <= 6, "Outcomes")
    for value in lesson["outcomes"]:
        text(value, "Outcome")
    for group, fields in (("predict", ("prompt", "hint")), ("reflection", ("prompt",))):
        require(isinstance(lesson.get(group), dict), group)
        for field in fields:
            text(lesson[group].get(field), group + " " + field)
    rubric = lesson["reflection"].get("rubric")
    require(isinstance(rubric, list) and len(rubric) >= 3, "Reflection rubric")
    for r in rubric:
        text(r, "Rubric")
    stages = lesson.get("explore", {}).get("stages")
    require(isinstance(stages, list) and len(stages) == 6, "Six stages")
    text(lesson["explore"].get("intro"), "Explore introduction")
    for stage in stages:
        for field in ("title", "body", "takeaway"):
            text(stage.get(field), "Stage " + field)
    p = lesson.get("practice")
    require(isinstance(p, dict) and p.get("kind") == "scalar" and p.get("calculator") == calculator, "Practice calculator")
    for field in ("prompt", "hint", "feedback_correct", "feedback_incorrect", "python"):
        text(p.get(field), "Practice " + field, 8000)
    require(p.get("answer_min") == -1000000 and p.get("answer_max") == 1000000, "Practice limits")
    require(number(p.get("tolerance")) and 0 < p["tolerance"] <= 0.001, "Tolerance")
    require(number(p.get("expected_value")) and abs(practice_answer(p) - p["expected_value"]) <= 1e-10, "Practice arithmetic disagrees with answer")
    require(p["answer_min"] <= p["expected_value"] <= p["answer_max"], "Practice answer outside accepted range")
    qs = lesson.get("questions")
    require(isinstance(qs, list) and len(qs) == 3, "Three questions")
    ids = set()
    for q in qs:
        require(isinstance(q.get("id"), str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,30}", q["id"]) and q["id"] not in ids, "Question id")
        ids.add(q["id"])
        text(q.get("prompt"), "Question")
        choices = q.get("choices")
        require(isinstance(choices, list) and len(choices) == 3, "Three choices")
        keys = set()
        for choice in choices:
            require(isinstance(choice.get("id"), str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,30}", choice["id"]) and choice["id"] not in keys, "Choice id")
            keys.add(choice["id"])
            for k in ("text", "feedback"):
                text(choice.get(k), k)
        require(q.get("correct_choice") in keys, "Answer key")
    require(isinstance(lesson.get("sources"), list) and lesson["sources"], "Sources")
    for source in lesson["sources"]:
        text(source.get("label"), "Source label")
        require(isinstance(source.get("url"), str) and source["url"].startswith("https://"), "Manual source URL")
    return lesson


def load_labs():
    bundle = json.loads((LABS / "lessons.json").read_text(encoding="utf-8"))
    exact(bundle, ("schema", "lessons"), "Labs bundle")
    require(bundle["schema"] == "avs.labs/1" and isinstance(bundle["lessons"], list) and len(bundle["lessons"]) == 8, "Eight labs")
    ids = set()
    for entry in bundle["lessons"]:
        exact(entry, ("course_id", "lesson", "demo"), "Lab entry")
        course_id = entry["course_id"]
        require(course_id in TOPICS and course_id not in ids, "Lab course ID")
        ids.add(course_id)
        lesson_id, kind, calculator = TOPICS[course_id]
        validate_lesson(entry["lesson"], lesson_id, calculator)
        validate_demo(entry["demo"], kind)
    return bundle


def portable_labs(course_id):
    require(course_id in TOPICS, "Unknown portable lesson")
    html = (LABS / "index.html").read_text(encoding="utf-8")
    for rel in ("../course.css", "labs.css"):
        css = (LABS / rel).read_text(encoding="utf-8")
        html, n = re.subn(r'<link\b[^>]*href=[\"\']' + re.escape(rel) + r'[\"\'][^>]*>', lambda _: "<style>\n" + css + "\n</style>", html)
        require(n == 1, "Missing stylesheet " + rel)
    for rel in ("../course-core.js", "labs-core.js", "data.js", "labs-ui.js"):
        script = (LABS / rel).read_text(encoding="utf-8").replace("</script", "<\\/script")
        if rel == "data.js":
            script += "\nglobalThis.AVSLabsDefaultLesson = " + json.dumps(course_id) + ";\n"
        html, n = re.subn(r'<script\b[^>]*src=[\"\']' + re.escape(rel) + r'[\"\'][^>]*>\s*</script>', lambda _: "<script>\n" + script + "\n</script>", html)
        require(n == 1, "Missing script " + rel)
    html = re.sub(r'<a\b[^>]*href=[\"\']\.\./\.\./course/index\.html[\"\'][^>]*>.*?</a>', '<span>Каталог — у повному пакеті курсу</span>', html, flags=re.S)
    html = html.replace('href="../../index.html"', 'href="https://lotoslena-maker.github.io/AI-Video-Studio/"')
    return html


def build(check=False, standalone_dir=None):
    autoencoder, convolution, labs = ae.load_bundle(), cnn.load_bundle(), load_labs()
    catalog = cnn.catalog_data(autoencoder["lesson"], convolution["lesson"], labs["lessons"])
    require(sum(l["status"] == "authored" for m in catalog["modules"] for l in m["lessons"]) == 10, "All ten lessons must be authored")
    targets = {
        ROOT / "docs/learn/data.js": ae.script_data(autoencoder),
        ROOT / "docs/learn/cnn/data.js": cnn.json_script("AVSCNNData", convolution),
        LABS / "data.js": cnn.json_script("AVSLabsData", labs),
        ROOT / "docs/course/catalog-data.js": cnn.json_script("AVSCatalogData", catalog),
    }
    for target, value in targets.items():
        if check:
            require(target.is_file() and target.read_text(encoding="utf-8") == value, str(target.relative_to(ROOT)) + " is stale")
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(value, encoding="utf-8")
    if standalone_dir:
        target_dir = Path(standalone_dir)
        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / "01_Autoencoder_UA.html").write_text(ae.portable_html(), encoding="utf-8")
        (target_dir / "02_CNN_UA.html").write_text(cnn.portable_html(), encoding="utf-8")
        for index, course_id in enumerate(TOPICS, 3):
            (target_dir / f"{index:02d}_{course_id}_UA.html").write_text(portable_labs(course_id), encoding="utf-8")
    print(json.dumps({"version": "2.0", "lessons": 10, "generated_files": 4, "check_only": check, "standalone_lessons": 10 if standalone_dir else 0, "network_used": False, "video_rendered": False}, ensure_ascii=False))
    return targets


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--standalone-dir", type=Path)
    args = parser.parse_args(argv)
    build(args.check, args.standalone_dir)


if __name__ == "__main__":
    main()

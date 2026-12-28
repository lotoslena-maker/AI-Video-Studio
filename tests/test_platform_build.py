"""Checks complete-course arithmetic, source consistency and portable outputs."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_platform as platform
from test_course_catalog import Links


class PlatformBuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bundle = platform.load_labs()

    def test_eight_exercises_match_independent_expected_values(self):
        answers = [1.25, 4, 0.5, 2 / 3, 60, 2, 6.5, 4]
        self.assertEqual(len(self.bundle["lessons"]), 8)
        for entry, answer in zip(self.bundle["lessons"], answers):
            p = entry["lesson"]["practice"]
            self.assertAlmostEqual(platform.practice_answer(p), answer, places=12)
            self.assertAlmostEqual(p["expected_value"], answer, places=12)
            compile(p["python"], '<displayed exercise>', 'exec')

    def test_invalid_arithmetic_and_unsupported_calculators_fail(self):
        for entry in self.bundle["lessons"]:
            bad = copy.deepcopy(entry["lesson"])
            bad["practice"]["expected_value"] += 1
            identity, _, calc = platform.TOPICS[entry["course_id"]]
            with self.assertRaises(ValueError):
                platform.validate_lesson(bad, identity, calc)
        for p in ({"calculator":"mean","parameters":{"values":[]}},
                  {"calculator":"mean","parameters":{"values":[True]}},
                  {"calculator":"uniform_probability","parameters":{"count":0}},
                  {"calculator":"remaining_budget","parameters":{"budget":3,"spent":4}},
                  {"calculator":"td_target","parameters":{"reward":1,"gamma":1.1,"next_value":4,"terminal":False}},
                  {"calculator":"exec","parameters":{}}):
            with self.assertRaises(ValueError):
                platform.practice_answer(p)

    def test_terminal_transition_ignores_bootstrap(self):
        p={"calculator":"dqn_target","parameters":{"reward":1,"gamma":0.9,"next_q":[3,2],"terminal":True}}
        self.assertEqual(platform.practice_answer(p),1)
        p["parameters"]["terminal"]=False
        self.assertAlmostEqual(platform.practice_answer(p),3.7)

    def test_python_rejects_data_that_browser_cannot_accept(self):
        by_id={entry['course_id']:entry for entry in self.bundle['lessons']}
        for mutation in (lambda d:d['parameters']['documents'][0].update(id='LONG'),
                         lambda d:d['parameters']['documents'][0].update(title='x'*201),
                         lambda d:d['parameters']['documents'][0].update(text='x'*2001)):
            demo=copy.deepcopy(by_id['rag_evidence']['demo']);mutation(demo)
            with self.assertRaises(ValueError):platform.validate_demo(demo,'rag')
        bad=copy.deepcopy(by_id['rnn_sequence']['lesson'])
        bad['practice']['parameters']={'previous':1000000,'input':1000000,'weight':1}
        bad['practice']['expected_value']=2000000
        with self.assertRaisesRegex(ValueError,'outside accepted range'):
            platform.validate_lesson(bad,'rnn-foundations','rnn_step')
        bad=copy.deepcopy(by_id['rnn_sequence']['lesson']);bad['title']='x'*301
        with self.assertRaises(ValueError):platform.validate_lesson(bad,'rnn-foundations','rnn_step')
        demo=copy.deepcopy(by_id['rl_feedback']['demo']);demo['parameters']['gamma']=0.3
        with self.assertRaises(ValueError):platform.validate_demo(demo,'rl')
        demo=copy.deepcopy(by_id['rnn_sequence']['demo']);demo['parameters']['sequence'][-1]=0.5
        with self.assertRaises(ValueError):platform.validate_demo(demo,'rnn')

    def test_generated_data_and_catalog_match_all_sources(self):
        targets = platform.build(check=True)
        self.assertEqual(len(targets), 4)
        self.assertEqual((ROOT/'docs/learn/labs/data.js').read_text(encoding='utf-8'), platform.cnn.json_script('AVSLabsData', self.bundle))

    def test_every_authored_lab_has_teacher_and_student_material(self):
        for course_id in platform.TOPICS:
            for name in ('lesson.md','teacher_notes.md'):
                p=ROOT/'courses/ai_foundations/lessons'/course_id/name
                self.assertTrue(p.is_file(),str(p))
                self.assertGreater(len(p.read_text(encoding='utf-8')),500,str(p))

    def test_portable_labs_embed_default_and_assets(self):
        for course_id in platform.TOPICS:
            html=platform.portable_labs(course_id)
            parsed=Links();parsed.feed(html)
            self.assertEqual(parsed.assets,[])
            self.assertEqual(parsed.scripts,4)
            self.assertIn('globalThis.AVSLabsDefaultLesson = '+json.dumps(course_id)+';',html)
            self.assertTrue(all(link.startswith(('https://','#','?')) for link in parsed.links),parsed.links)

    def test_source_validation_never_requires_model_or_video(self):
        with tempfile.TemporaryDirectory() as tmp:
            platform.build(check=True,standalone_dir=tmp)
            self.assertEqual(len(list(Path(tmp).glob('*.html'))),10)
            self.assertFalse(list(Path(tmp).glob('*.mp4')))


if __name__ == '__main__':
    unittest.main()

"""Offline tests; no network, no GitHub Actions, no API calls."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageChops

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from science import DiagramFrames, load_catalog, resolve_diagram, point_on_path


class DiagramTests(unittest.TestCase):
    def test_library(self):
        diagrams=load_catalog()['diagrams']
        self.assertEqual(len(diagrams), 10)
        for key,d in diagrams.items():
            with self.subTest(key=key):
                self.assertTrue(d['shapes'])
                self.assertTrue(d['flows'])
                self.assertGreater(d['period'],0)
                self.assertEqual(resolve_diagram(key,{}),key)
                for w,h in [(360,640),(1080,1920)]:
                    anim=DiagramFrames(key,w,h)
                    a,b=anim.frame(0),anim.frame(.8)
                    self.assertEqual(a.size,(w,h))
                    self.assertEqual(a.mode,'RGB')
                    self.assertIsNotNone(ImageChops.difference(a,b).getbbox())
                    self.assertIsNone(ImageChops.difference(a,anim.frame(0)).getbbox())

    def test_modes(self):
        self.assertIsNone(resolve_diagram('custom',{}))
        self.assertIsNone(resolve_diagram('cnn',{'diagram':'static'}))
        self.assertIsNone(resolve_diagram('cnn',{'image':'example.png','diagram':'dqn'}))
        self.assertEqual(resolve_diagram('custom',{'diagram':'transformer'}),'transformer')
        with self.assertRaises(ValueError): resolve_diagram('cnn',{'diagram':'unknown'})

    def test_polyline(self):
        self.assertEqual(point_on_path([[0,0],[10,0],[10,10]], .75),(10,5))

if __name__=='__main__':unittest.main()

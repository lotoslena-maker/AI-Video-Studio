"""Checks recorded teaching evidence and frame geometry without video encoding."""
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from storyboards import AutoencoderStoryFrames, load_demo


class StoryboardTests(unittest.TestCase):
    def test_recorded_data_consistent(self):
        d=load_demo()
        mse=sum((a-b)**2 for ra,rb in zip(d['input'],d['reconstruction']) for a,b in zip(ra,rb))/256
        self.assertAlmostEqual(mse,d['sample_mse'],places=6)
        self.assertNotEqual(d['sample_mse'],d['train_mse_final'])
        self.assertGreater(len(d['checkpoints']),1)

    def test_distinct_stages_at_both_sizes(self):
        for w,h in ((360,640),(1080,1920)):
            images=[AutoencoderStoryFrames(w,h,i,10).frame(5) for i in range(6)]
            self.assertEqual(len({im.tobytes() for im in images}),6)
            for im in images:
                self.assertEqual(im.size,(w,h));self.assertEqual(im.mode,'RGB')
                # Content remains between fixed title/subtitle strips.
                self.assertTrue(all(lo==hi for lo,hi in im.crop((0,0,w,int(h*.17))).getextrema()))
                self.assertTrue(all(lo==hi for lo,hi in im.crop((0,int(h*.82),w,h)).getextrema()))

    def test_training_scene_changes_between_recorded_steps(self):
        engine=AutoencoderStoryFrames(360,640,4,10)
        self.assertNotEqual(engine.frame(0).tobytes(),engine.frame(9.9).tobytes())
        self.assertEqual(engine.frame(0).tobytes(),engine.frame(-1).tobytes())

    def test_invalid_stage_and_time_rejected(self):
        for value in (True,-1,6,1.5,float('inf')):
            with self.assertRaises(ValueError):AutoencoderStoryFrames(360,640,value,10)
        self.assertEqual(AutoencoderStoryFrames(360,640,1.0,10).step,1)
        with self.assertRaises(ValueError):AutoencoderStoryFrames(360,640,0,10).frame(float('nan'))

    def test_page_example_and_cli_example_identical(self):
        a=json.loads((ROOT/'projects/autoencoder_worked/script.json').read_text(encoding='utf-8'))
        b=json.loads((ROOT/'docs/data/autoencoder-worked.json').read_text(encoding='utf-8'))
        self.assertEqual(a,b)
        self.assertEqual(sum(s['seconds'] for s in a['scenes']),55)
        self.assertEqual([s['story_step'] for s in a['scenes']],list(range(6)))


if __name__=='__main__':unittest.main()

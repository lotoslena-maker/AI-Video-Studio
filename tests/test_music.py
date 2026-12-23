"""Offline audio-only tests; never render video or contact GitHub."""
from array import array
from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from music import STYLES, load_music_catalog, soundtrack_options, music_source, write_soundtrack, generated_mix_filter


class MusicTests(unittest.TestCase):
    def test_options_and_legacy(self):
        self.assertIsNone(soundtrack_options({}))
        self.assertEqual(music_source({}), (None, None, 0.0))
        self.assertEqual(music_source({'music':'own.mp3'}), ('file','own.mp3',.12))
        self.assertEqual(music_source({'music':'own.mp3','soundtrack':{'style':'science','volume':.4}}), ('file','own.mp3',.12))
        self.assertEqual(music_source({'soundtrack':{'style':'science'}}), ('generated','science',.2))
        self.assertEqual(music_source({'soundtrack':{'style':'science','volume':0}}), ('generated','science',0))
        for bad in [None, [], {}, {'style':'unknown'}, {'style':'ambient','volume':True}, {'style':'ambient','volume':'0.5'}, {'style':'ambient','volume':1.01}, {'style':'ambient','volume':float('nan')}]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                soundtrack_options({'soundtrack':bad})

    def test_four_styles_exact_duration_and_fades(self):
        rate=load_music_catalog()['sample_rate']
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); signatures=[]
            for style in STYLES:
                with self.subTest(style=style):
                    path=write_soundtrack(root/(style+'.wav'),style,2.375)
                    with wave.open(str(path),'rb') as w:
                        self.assertEqual((w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes()),(2,2,rate,57000))
                        pcm=w.readframes(w.getnframes())
                    values=array('h',pcm)
                    if sys.byteorder!='little':values.byteswap()
                    self.assertEqual(list(values[:2])+list(values[-2:]),[0,0,0,0])
                    self.assertGreater(max(map(abs,values)),100)
                    self.assertLessEqual(max(map(abs,values)),22937)
                    self.assertNotEqual(values[::2],values[1::2])
                    self.assertEqual(path.read_bytes(),write_soundtrack(root/'again.wav',style,2.375).read_bytes())
                    signatures.append(pcm)
            self.assertEqual(len(set(signatures)),4)

    def test_duration_bounds(self):
        for seconds in [0,-1,float('inf'),float('nan'),True,14401]:
            with self.assertRaises(ValueError):write_soundtrack('never.wav','ambient',seconds)
        with self.assertRaises(ValueError):write_soundtrack('never.wav','unknown',1)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'FFmpeg unavailable')
    def test_audio_mix_and_gain(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);track=write_soundtrack(root/'music.wav','science',2)
            # Audio only: use exactly the filter graph called by studio.py.
            def mix(gain):
                path=root/f'{gain}.wav'
                subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','anullsrc=r=48000:cl=stereo:d=2','-i',str(track),'-filter_complex',generated_mix_filter(gain),'-map','[a]','-c:a','pcm_s16le',str(path)],check=True)
                with wave.open(str(path),'rb') as w:
                    self.assertEqual(w.getnchannels(),2);self.assertEqual(w.getframerate(),48000)
                    self.assertAlmostEqual(w.getnframes()/48000,2,places=2)
                    a=array('h',w.readframes(w.getnframes()))
                if sys.byteorder!='little':a.byteswap()
                return max(map(abs,a))
            self.assertEqual(mix(0),0)
            low,high=mix(.2),mix(.4)
            self.assertGreater(low,100)
            self.assertAlmostEqual(high/low,2,places=2)
            # With voice + music, check limiter and duration, not video rendering.
            subprocess.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2','-i',str(track),'-filter_complex',generated_mix_filter(.5),'-map','[a]','-c:a','aac',str(root/'mixed.m4a')],check=True)
            self.assertGreater((root/'mixed.m4a').stat().st_size,1000)

if __name__=='__main__':unittest.main()

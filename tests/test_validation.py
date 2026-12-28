"""Regression tests for audited failures; never encode video or access a network."""
from copy import deepcopy
import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import wave
from unittest.mock import patch
from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import studio
import science
import validation
from validation import ValidationError, preflight, validate_config
from layout import caption_layout, font

SHORT = {'title': 'Навчальний приклад', 'scenes': [
    {'title': 'Вхід', 'narration': 'Конкретні дані для прикладу.', 'seconds': 1, 'diagram': 'autoencoder'}]}
LONG_CAPTION = ('Автоенкодер навчається стискати зображення до компактного набору чисел і відновлювати його. '
    'Енкодер виділяє корисні ознаки, прихований простір зберігає представлення, а декодер будує реконструкцію. '
    'Під час навчання модель порівнює вхід із відновленим результатом та оновлює ваги, щоб зменшити помилку. '
    'Надто вузький прихований простір може втрачати важливі деталі, тому якість перевіряють на нових зображеннях, '
    'яких модель не бачила під час навчання.')


class ConfigValidationTests(unittest.TestCase):
    def test_supplied_types_are_not_coerced(self):
        for seconds in (True, '1', float('nan'), float('inf'), .01, -2, 1_000_000_000, None):
            with self.subTest(seconds=seconds):
                config = deepcopy(SHORT)
                config['scenes'][0]['seconds'] = seconds
                with self.assertRaises(ValidationError):
                    validate_config(config)
        for field in ('title', 'narration', 'caption', 'image', 'audio', 'diagram'):
            config = deepcopy(SHORT)
            config['scenes'][0][field] = 5
            with self.subTest(field=field), self.assertRaises(ValidationError):
                validate_config(config)

    def test_defaults_metadata_and_independent_voice_are_preserved(self):
        config = {'title': 'Приклад', 'course': {'lesson': 2}, 'scenes': [
            {'narration': 'Докладний текст майбутнього озвучення. '*30, 'caption': 'Короткий субтитр.'}]}
        original = deepcopy(config)
        normalized = validate_config(config)
        self.assertEqual(config, original)
        self.assertEqual(normalized['scenes'][0]['seconds'], 8)
        self.assertEqual(normalized['scenes'][0]['title'], 'Приклад')
        self.assertEqual(normalized['scenes'][0]['narration'], config['scenes'][0]['narration'])
        self.assertEqual(normalized['course'], {'lesson': 2})

    def test_limits_and_preview_budget(self):
        config = deepcopy(SHORT)
        config['scenes'] = [dict(config['scenes'][0], seconds=70)]*2
        validate_config(config)
        with self.assertRaises(ValidationError):
            validate_config(config, preview=True)
        for mutate in (
            lambda c: c.update(title='x'*121),
            lambda c: c['scenes'][0].update(caption='x'*501),
            lambda c: c['scenes'][0].update(narration='x'*4001, caption='short'),
            lambda c: c.update(scenes=[deepcopy(c['scenes'][0])]*101),
            lambda c: c.update(metadata='x'*validation.load_rules()['max_json_bytes']),
            lambda c: c.update(schema_version=True),
            lambda c: c.update(schema_version=2),
        ):
            config = deepcopy(SHORT)
            mutate(config)
            with self.assertRaises(ValidationError):
                validate_config(config)

    def test_storyboard_contract(self):
        config = deepcopy(SHORT)
        config['scenes'][0].update(storyboard='autoencoder_demo', story_step=0)
        validate_config(config)
        for step in (True, -1, 6, 1.5, '2', None):
            config['scenes'][0]['story_step'] = step
            with self.subTest(step=step), self.assertRaises(ValidationError):
                validate_config(config)
        config = deepcopy(SHORT)
        config['scenes'][0]['story_step'] = 0
        with self.assertRaises(ValidationError):
            validate_config(config)


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.project_dir = self.root/'project'
        self.project_dir.mkdir()
        self.script = self.project_dir/'script.json'

    def tearDown(self):
        self.temp.cleanup()

    def write(self, config):
        self.script.write_text(json.dumps(config, ensure_ascii=False), encoding='utf-8')
        return self.script

    def test_bundled_library_both_layouts_without_subprocess(self):
        for script in sorted((ROOT/'projects').glob('*/script.json')):
            for preview in (True, False):
                with self.subTest(project=script.parent.name, preview=preview), patch.object(
                        validation.subprocess, 'run', side_effect=AssertionError('No process permitted')):
                    plan = preflight(script, preview)
                    self.assertGreater(len(plan.scenes), 0)
                    self.assertGreater(plan.total_frames, 0)

    def test_all_missing_assets_are_rejected_before_encoder(self):
        config = deepcopy(SHORT)
        config['music'] = 'absent.mp3'
        config['scenes'].append(dict(config['scenes'][0], image='missing.png'))
        self.write(config)
        with patch.object(studio, 'run') as run, patch.object(studio, 'run_frames') as frames:
            with self.assertRaises(ValidationError) as result:
                studio.render(self.script, self.root/'new-output/result.mp4', preview=True)
            self.assertIn('music', str(result.exception))
            self.assertIn('Сцена 2', str(result.exception))
            run.assert_not_called()
            frames.assert_not_called()
        self.assertFalse((self.root/'new-output').exists())

    def test_exact_450_character_caption_fails_before_encoder(self):
        self.assertEqual(len(LONG_CAPTION), 450)
        config = deepcopy(SHORT)
        config['scenes'][0]['narration'] = LONG_CAPTION
        validate_config(config)
        self.write(config)
        for preview in (True, False):
            with self.subTest(preview=preview), patch.object(studio, 'run') as run, patch.object(studio, 'run_frames') as frames:
                with self.assertRaisesRegex(ValidationError, 'Сцена 1: Субтитри'):
                    studio.render(self.script, self.root/'result.mp4', preview=preview)
                run.assert_not_called()
                frames.assert_not_called()

    def test_paths_are_confined_including_symlinks(self):
        outside = self.root/'outside.png'
        Image.new('RGB', (2, 2)).save(outside)
        (self.project_dir/'linked.png').symlink_to(outside)
        for value in ('../outside.png', str(outside), 'linked.png'):
            config = deepcopy(SHORT)
            config['scenes'][0]['image'] = value
            self.write(config)
            with self.subTest(value=value), patch.object(validation.Image, 'open') as opened:
                with self.assertRaises(ValidationError):
                    preflight(self.script, preview=True)
                opened.assert_not_called()
        Image.new('RGB', (2, 2)).save(self.project_dir/'inside.png')
        config['scenes'][0]['image'] = 'inside.png'
        self.write(config)
        self.assertEqual(preflight(self.script, True).scenes[0].image.name, 'inside.png')

    def test_image_body_and_size_checked_before_render(self):
        path = self.project_dir/'invalid.png'
        path.write_text('not an image')
        config = deepcopy(SHORT)
        config['scenes'][0]['image'] = path.name
        self.write(config)
        with self.assertRaisesRegex(ValidationError, 'зображення'):
            preflight(self.script, True)
        Image.new('RGB', (20, 20)).save(path)
        rules = dict(validation.load_rules(), max_image_pixels=100)
        with patch.object(validation, 'load_rules', return_value=rules), self.assertRaisesRegex(ValidationError, 'пікселів'):
            preflight(self.script, True)
        Image.new('RGB', (2, 2)).save(self.project_dir/'image.eps')
        config['scenes'][0]['image'] = 'image.eps'
        self.write(config)
        with self.assertRaisesRegex(ValidationError, 'виконавчі формати'):
            preflight(self.script, True)

    def test_long_static_caption_stays_inside_frame(self):
        caption = ('Зображення зберігає деталі. '*15).strip()
        self.assertEqual(len(caption), 419)
        for width, height in ((360, 640), (1080, 1920)):
            layout = caption_layout(caption, width, height, animated=False)
            draw = ImageDraw.Draw(Image.new('RGB', (1, 1)))
            box = draw.multiline_textbbox((width/2, layout.y), layout.text,
                font=font(layout.font_size), spacing=layout.spacing, anchor='ma', align='center')
            with self.subTest(size=(width, height)):
                self.assertGreaterEqual(box[1], height*.17)
                self.assertLessEqual(box[3], height)
                self.assertLessEqual(layout.y+layout.height+width*.05, height)

    def test_audio_extension_and_media_type_are_checked(self):
        (self.project_dir/'voice.wav').write_bytes(b'fixture')
        config = deepcopy(SHORT)
        config['scenes'][0]['audio'] = 'voice.wav'
        self.write(config)
        with patch.object(validation, 'probe_audio', return_value=121), self.assertRaisesRegex(ValidationError, 'аудіо'):
            preflight(self.script, True)
        with patch.object(validation.subprocess, 'run', return_value=subprocess.CompletedProcess(
                [], 0, stdout='{"streams":[{"codec_type":"video"}],"format":{"duration":"2"}}')):
            with self.assertRaisesRegex(ValidationError, 'аудіофайл'):
                validation.probe_audio(self.project_dir/'voice.wav')

    def test_local_wav_probe_and_playlist_rejection(self):
        voice = self.project_dir/'voice.wav'
        with wave.open(str(voice), 'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(8000)
            wav.writeframes(b'\x00\x00'*800)
        self.assertAlmostEqual(validation.probe_audio(voice), .1, places=3)
        playlist = self.project_dir/'list.m3u8'
        playlist.write_text('#EXTM3U\nfile:///not-used\n')
        with patch.object(validation.subprocess, 'run') as probe:
            with self.assertRaisesRegex(ValidationError, 'плейлисти'):
                validation.probe_audio(playlist)
            probe.assert_not_called()
        self.assertIn('file,pipe', validation.audio_input_args(voice))

    def test_raw_file_size_and_invalid_json(self):
        for raw in (b' '* (validation.load_rules()['max_json_bytes']+1), b'{"title":NaN}', b'\xff'):
            self.script.write_bytes(raw)
            with self.subTest(length=len(raw)), self.assertRaises(ValidationError):
                preflight(self.script)

    def test_validation_cli_requires_no_encoder_for_library(self):
        output = io.StringIO()
        with (patch.object(studio.shutil, 'which', return_value=None), patch.object(
                validation.subprocess, 'run', side_effect=AssertionError('No encoder or probe permitted')),
                contextlib.redirect_stdout(output)):
            code = studio.main(['--validate', '--all', '--preview', '--json'])
        report = json.loads(output.getvalue())
        self.assertEqual(code, 0)
        self.assertTrue(report['valid'])
        self.assertGreaterEqual(len(report['projects']), 10)


class EncoderBoundaryTests(unittest.TestCase):
    def test_storyboard_title_is_present_on_every_dynamic_frame(self):
        config = deepcopy(SHORT)
        config['scenes'][0].update(storyboard='autoencoder_demo', story_step=0)
        with tempfile.TemporaryDirectory() as directory:
            script = Path(directory)/'script.json'
            script.write_text(json.dumps(config), encoding='utf-8')
            plan = preflight(script, preview=True)
            image, animation = studio._scene_image(plan, plan.scenes[0])
            header = image.crop((0, 0, 360, int(640*.17)))
            blank = Image.new('RGB', header.size, '#0F172A')
            self.assertIsNotNone(ImageChops.difference(header, blank).getbbox())
            for elapsed in (0, .5):
                frame_header = animation.frame(elapsed).crop((0, 0, 360, int(640*.17)))
                self.assertIsNone(ImageChops.difference(header, frame_header).getbbox())

    def test_relative_concat_and_atomic_completed_output_with_mocks(self):
        with tempfile.TemporaryDirectory(prefix="O'Connor-") as directory:
            root = Path(directory)
            script = root/'script.json'
            script.write_text(json.dumps(SHORT), encoding='utf-8')
            output = root/'result.bin'
            lists = []
            def fake_run(args, **kwargs):
                strings = [str(x) for x in args]
                if 'concat' in strings:
                    listing = Path(strings[strings.index('-i')+1])
                    lists.append(listing.read_text())
                    self.assertEqual(strings[strings.index('-safe')+1], '1')
                Path(strings[-1]).write_bytes(b'fake-completed-output')
            def fake_frames(args, *unused, **kwargs):
                Path(args[-1]).write_bytes(b'fake-scene-output')
            with patch.object(studio, 'run', side_effect=fake_run), patch.object(studio, 'run_frames', side_effect=fake_frames), contextlib.redirect_stdout(io.StringIO()):
                studio.render(script, output, preview=True)
            self.assertEqual(lists, ["file 'clip0.mp4'\n"])
            self.assertEqual(output.read_bytes(), b'fake-completed-output')
            self.assertEqual(list(root.glob('.result-*.mp4')), [])

    def test_old_completed_output_survives_encoder_error(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            script = root/'script.json'
            script.write_text(json.dumps(SHORT), encoding='utf-8')
            output = root/'result.bin'
            output.write_bytes(b'old-result')
            with patch.object(studio, 'run_frames', side_effect=RuntimeError('encoder failed')):
                with self.assertRaisesRegex(RuntimeError, 'encoder failed'):
                    studio.render(script, output, preview=True)
            self.assertEqual(output.read_bytes(), b'old-result')

    def test_repeated_broken_pipe_preserves_diagnostic_and_waits(self):
        class Pipe:
            def write(self, data):
                raise BrokenPipeError('write')
            def close(self):
                raise BrokenPipeError('close')
        class Process:
            stdin = Pipe()
            waits = 0
            def wait(self, timeout=None):
                self.waits += 1
                return 1
            def kill(self):
                pass
        process = Process()
        def popen(args, **kwargs):
            kwargs['stderr'].write(b'real encoder diagnostic')
            return process
        class Animation:
            def frame(self, elapsed):
                return Image.new('RGB', (2, 2))
        with patch.object(science.subprocess, 'Popen', side_effect=popen):
            with self.assertRaisesRegex(RuntimeError, 'real encoder diagnostic'):
                science.run_frames(['never-started'], Animation(), 1, 30, timeout=1)
        self.assertEqual(process.waits, 1)


if __name__ == '__main__':
    unittest.main()

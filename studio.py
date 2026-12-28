"""Offline educational video renderer with validation before encoding."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from PIL import Image, ImageDraw, ImageOps
from science import DiagramFrames, run_frames
from music import write_soundtrack, generated_mix_filter
from layout import font, draw_caption
from validation import (FPS, ValidationError, enforce_effective_durations, load_rules,
                        preflight, probe_audio, remaining, audio_input_args)

ROOT = Path(__file__).resolve().parent
validate_project = preflight


def run(args, *, deadline=None, **kwargs):
    """Bounded subprocess execution without a shell."""
    timeout = min(kwargs.pop('timeout', load_rules()['process_timeout_seconds']), remaining(deadline))
    return subprocess.run([str(a) for a in args], check=True, timeout=timeout, **kwargs)


def duration(path, deadline=None):
    return probe_audio(path, deadline)


def _draw_title(image, scene, width, height):
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, width, int(height*.17)), fill='#0F172A')
    draw.multiline_text((width/2, scene.title.y), scene.title.text,
                        font=font(scene.title.font_size), fill='#67E8F9',
                        anchor='mm', align='center', spacing=scene.title.spacing)


class _StoryboardTitle:
    """The data storyboard rebuilds frames, so paint its title on every frame."""
    def __init__(self, animation, scene, width, height):
        self.animation, self.scene = animation, scene
        self.width, self.height = width, height
        self.base = animation.base

    def frame(self, elapsed):
        image = self.animation.frame(elapsed)
        _draw_title(image, self.scene, self.width, self.height)
        return image


def _scene_image(plan, scene):
    w, h = plan.width, plan.height
    animation = None
    if scene.image:
        with Image.open(scene.image) as source:
            image = ImageOps.fit(source.convert('RGB'), (w, h))
    elif scene.scene.get('storyboard') == 'autoencoder_demo':
        from storyboards import AutoencoderStoryFrames
        animation = AutoencoderStoryFrames(w, h, int(scene.scene['story_step']), scene.seconds)
        image = animation.base
    elif scene.diagram_id:
        animation = DiagramFrames(scene.diagram_id, w, h, scene.index)
        image = animation.base
    elif plan.project.parent.name == 'autoencoder':
        # Preserve the previous static autoencoder background.
        image = Image.new('RGB', (w, h), '#0F172A')
        draw = ImageDraw.Draw(image)
        for j in range(5):
            count = [7, 5, 2, 5, 7][j]
            y = int(h*(.24+j*.12))
            xs = [int(w*(k+1)/(count+1)) for k in range(count)]
            if j:
                for x in xs:
                    for px in previous:
                        draw.line((px, py, x, y), fill='#24536b', width=max(1, w//360))
            for x in xs:
                radius = w//45
                draw.ellipse((x-radius, y-radius, x+radius, y+radius),
                             fill='#FBBF24' if j == 2 else '#22D3EE')
            previous, py = xs, y
    else:
        image = Image.new('RGB', (w, h), '#0F172A')
        ImageDraw.Draw(image).text((w/2, h/2), f'{scene.index+1:02d} / {len(plan.scenes):02d}',
                                  font=font(w//11), fill='#FBBF24', anchor='mm')
    _draw_title(image, scene, w, h)
    if animation is not None and scene.scene.get('storyboard'):
        animation = _StoryboardTitle(animation, scene, w, h)
    return image, animation


def _prepare_voice(plan, temp, piper_model, deadline):
    """Generate every optional voice track before any scene encoding."""
    if not piper_model:
        return
    model = Path(piper_model).resolve()
    if not model.is_file():
        raise ValidationError('Файл локальної моделі Piper не знайдено.')
    if not shutil.which('piper'):
        raise ValidationError('Для озвучення потрібен локальний Piper у PATH.')
    for scene in plan.scenes:
        if scene.audio or not scene.scene['narration']:
            continue
        audio = temp/f'voice{scene.index}.wav'
        run(['piper', '--model', model, '--output_file', audio],
            input=scene.scene['narration'].encode('utf-8'), deadline=deadline)
        seconds = max(scene.seconds, duration(audio, deadline)+.3)
        scene.frames = round(seconds*FPS)
        scene.seconds = scene.frames/FPS
        scene.audio = audio
    enforce_effective_durations(plan.scenes, plan.preview)


def render(project, out, piper_model=None, preview=False):
    """Validate all scenes/assets/layouts first. Positional v1.5 API is preserved."""
    deadline = time.monotonic()+load_rules()['process_timeout_seconds']
    plan = preflight(project, preview=preview, deadline=deadline)
    out = Path(out)
    w, h, fps = plan.width, plan.height, FPS
    # No output directory or encoder is created before a successful preflight.
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as directory:
        temp = Path(directory)
        clips = []
        _prepare_voice(plan, temp, piper_model, deadline)
        for scene in plan.scenes:
            remaining(deadline)
            i, sec, frames = scene.index, scene.seconds, scene.frames
            image, animation = _scene_image(plan, scene)
            img = temp/f'img{i}.png'
            if animation is None:
                image.save(img)
            overlay = Image.new('RGBA', (w, h))
            draw_caption(overlay, scene.caption, w, h)
            ov = temp/f'ov{i}.png'
            overlay.save(ov)
            clip = temp/f'clip{i}.mp4'
            fade = min(.3, sec/3)
            vf = (f"[0:v]scale={w*2}:{h*2},zoompan=z='1+0.06*on/{max(1, frames-1)}':"
                  f"x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={frames}:s={w}x{h}:fps={fps}[bg];"
                  f"[bg][1:v]overlay=0:0,fade=t=in:st=0:d={fade},"
                  f"fade=t=out:st={sec-fade}:d={fade},format=yuv420p[v]")
            if animation is not None:
                vf = (f"[0:v][1:v]overlay=0:0,fade=t=in:st=0:d={fade},"
                      f"fade=t=out:st={sec-fade}:d={fade},format=yuv420p[v]")
                args = ['ffmpeg', '-v', 'error', '-y', '-filter_complex_threads', '1',
                        '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', f'{w}x{h}',
                        '-framerate', str(fps), '-i', 'pipe:0', '-i', ov]
            else:
                args = ['ffmpeg', '-v', 'error', '-y', '-filter_complex_threads', '1', '-i', img, '-i', ov]
            args += [*audio_input_args(scene.audio), '-i', scene.audio] if scene.audio else ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
            args += ['-filter_complex', vf, '-map', '[v]', '-map', '2:a', '-af', 'apad', '-t', str(sec),
                     '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-c:a', 'aac',
                     '-ar', '48000', '-ac', '2', clip]
            if animation is not None:
                run_frames(args, animation, frames, fps, timeout=remaining(deadline))
            else:
                run(args, deadline=deadline)
            clips.append(clip)
            print(f'Сцена {i+1}: {sec:.2f} с')
        listing = temp/'concat.txt'
        # Controlled relative filenames avoid quoting user/TEMP path components.
        listing.write_text(''.join(f"file '{clip.name}'\n" for clip in clips), encoding='utf-8')
        joined = temp/'joined.mp4'
        run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '1', '-i', listing,
             '-c', 'copy', joined], deadline=deadline)
        staged = temp/'completed.mp4'
        if plan.music_kind == 'generated' and plan.music_volume > 0:
            joined_seconds = duration(joined, deadline)
            if joined_seconds > plan.total_seconds+1:
                raise ValidationError('Тривалість складеного відео не відповідає перевіреному плану.')
            track = write_soundtrack(temp/'soundtrack.wav', plan.music_value, joined_seconds)
            remaining(deadline)
            run(['ffmpeg', '-v', 'error', '-y', '-i', joined, '-i', track, '-filter_complex',
                 generated_mix_filter(plan.music_volume), '-map', '0:v', '-map', '[a]', '-c:v', 'copy',
                 '-c:a', 'aac', '-ar', '48000', '-movflags', '+faststart', staged], deadline=deadline)
        elif plan.music_kind == 'file':
            run(['ffmpeg', '-v', 'error', '-y', '-i', joined, '-stream_loop', '-1',
                 *audio_input_args(plan.music_path), '-i', plan.music_path,
                 '-filter_complex', '[1:a]volume=0.12[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]',
                 '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-movflags', '+faststart', staged],
                deadline=deadline)
        else:
            run(['ffmpeg', '-v', 'error', '-y', '-i', joined, '-c', 'copy', '-movflags', '+faststart', staged],
                deadline=deadline)
        remaining(deadline)
        # An encoder failure never replaces the user's previous completed result.
        with tempfile.NamedTemporaryFile(prefix=f'.{out.stem}-', suffix='.mp4', dir=out.parent, delete=False) as handle:
            final_temp = Path(handle.name)
        try:
            shutil.copyfile(staged, final_temp)
            final_temp.replace(out)
        finally:
            final_temp.unlink(missing_ok=True)
    print(out)


def main(argv=None):
    parser = argparse.ArgumentParser(description='AI Video Studio: перевірка та локальне створення навчального відео.')
    parser.add_argument('project', nargs='?', type=Path)
    parser.add_argument('--all', action='store_true', help='Усі сценарії бібліотеки')
    parser.add_argument('--preview', action='store_true', help='360×640, до 120 секунд')
    parser.add_argument('--piper-model', type=Path)
    parser.add_argument('--validate', action='store_true', help='Перевірити сценарій, матеріали й текст без відеокодування')
    parser.add_argument('--json', action='store_true', help='JSON-звіт разом із --validate')
    args = parser.parse_args(argv)
    if args.project and args.all:
        parser.error('Оберіть один проєкт або --all.')
    if args.json and not args.validate:
        parser.error('--json використовується разом із --validate.')
    projects = sorted((ROOT/'projects').glob('*/script.json')) if args.all else [args.project or ROOT/'projects/autoencoder/script.json']
    if not args.validate and (not shutil.which('ffmpeg') or not shutil.which('ffprobe')):
        parser.error('Встановіть FFmpeg і ffprobe та додайте їх до PATH.')
    results = []
    for project in projects:
        try:
            if args.validate:
                plan = preflight(project, preview=args.preview,
                                 deadline=time.monotonic()+load_rules()['process_timeout_seconds'])
                report = plan.report()
                if args.piper_model:
                    report['warnings'].append('Piper не запускався. Тривалість майбутнього голосу буде перевірена після синтезу до кодування сцен.')
            else:
                output = ROOT/'output'/f'{project.parent.name}{"_preview" if args.preview else ""}.mp4'
                render(project.resolve(), output, args.piper_model, args.preview)
                report = {'valid': True, 'project': str(project), 'output': str(output)}
        except (ValidationError, ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            report = {'valid': False, 'project': str(project), 'video_encoded': False,
                      'errors': exc.errors if isinstance(exc, ValidationError) else [str(exc)]}
        results.append(report)
        if not args.json:
            if report['valid'] and args.validate:
                print(f'OK {project.parent.name}: {report["scenes"]} сцен, {report["seconds"]:g} с. Відео не створювалося.')
                for warning in report.get('warnings', []):
                    print('Увага: '+warning)
            elif not report['valid']:
                print(f'ПОМИЛКА {project}:\n'+'\n'.join(report['errors']), file=sys.stderr)
    if args.json:
        print(json.dumps({'valid': all(item['valid'] for item in results), 'projects': results}, ensure_ascii=False, indent=2))
    return 0 if all(item['valid'] for item in results) else 1


if __name__ == '__main__':
    raise SystemExit(main())

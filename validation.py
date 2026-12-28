"""Bounded, offline project validation before any video encoder is started."""
from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
import json
import math
from pathlib import Path
import subprocess
import time
import warnings
from PIL import Image
from layout import caption_layout, title_layout, TextLayout
from music import music_source
from science import resolve_diagram

ROOT = Path(__file__).resolve().parent
FPS = 30
AUDIO_FORMATS = {'.wav': 'wav', '.mp3': 'mp3', '.m4a': 'mov', '.mp4': 'mov',
                 '.aac': 'aac', '.ogg': 'ogg', '.opus': 'ogg', '.flac': 'flac'}


class ValidationError(ValueError):
    def __init__(self, errors):
        self.errors = errors if isinstance(errors, list) else [str(errors)]
        super().__init__('\n'.join(self.errors))


@lru_cache(maxsize=1)
def load_rules():
    return json.loads((ROOT/'docs/project-rules.json').read_text(encoding='utf-8'))


def remaining(deadline=None, cap=None):
    limit = float(cap or load_rules()['process_timeout_seconds'])
    if deadline is not None:
        limit = min(limit, deadline-time.monotonic())
    if limit <= 0:
        raise TimeoutError('Вичерпано час виконання проєкту.')
    return limit


def _text(value, name, limit, errors, nonempty=False):
    if not isinstance(value, str):
        errors.append(f'{name}: очікується текст.')
    elif (nonempty and not value.strip()) or len(value) > limit:
        errors.append(f'{name}: потрібен {"непорожній " if nonempty else ""}текст до {limit} символів.')


def path_valid(value):
    if not isinstance(value, str) or len(value) > load_rules()['max_path_chars']:
        return False
    return not value or (not value.startswith('/') and '\\' not in value and ':' not in value
                         and not any(part in ('', '.', '..') for part in value.split('/'))
                         and not any(ord(c) < 32 or ord(c) == 127 for c in value))


def validate_config(config, preview=False):
    """Return a defensive copy; never coerce supplied values or mutate a draft."""
    rules = load_rules()
    errors = []
    if not isinstance(config, dict):
        raise ValidationError('Сценарій має бути JSON-об’єктом.')
    try:
        size = len(json.dumps(config, ensure_ascii=False, allow_nan=False,
                              separators=(',', ':')).encode('utf-8'))
    except (TypeError, ValueError, UnicodeError, RecursionError) as exc:
        raise ValidationError('Сценарій має містити лише коректні скінченні JSON-значення.') from exc
    if size > rules['max_json_bytes']:
        raise ValidationError(f'JSON перевищує {rules["max_json_bytes"]} байтів.')
    if 'schema_version' in config and (isinstance(config['schema_version'], bool)
            or not isinstance(config['schema_version'], (int, float)) or config['schema_version'] != 1):
        errors.append('schema_version: підтримується лише версія 1.')
    title = config.get('title')
    _text(title, 'title', rules['max_title_chars'], errors, nonempty=True)
    scenes = config.get('scenes')
    if not isinstance(scenes, list) or not 1 <= len(scenes) <= rules['max_scenes']:
        errors.append(f'scenes: потрібен масив від 1 до {rules["max_scenes"]} сцен.')
        raise ValidationError(errors)
    result = deepcopy(config)
    total = 0.0
    for index, original in enumerate(scenes):
        name = f'Сцена {index+1}'
        if not isinstance(original, dict):
            errors.append(f'{name}: потрібен JSON-об’єкт.')
            continue
        scene = result['scenes'][index]
        scene.setdefault('title', title)
        scene.setdefault('narration', '')
        scene.setdefault('seconds', 8)
        _text(scene['title'], f'{name}, title', rules['max_scene_title_chars'], errors, nonempty=True)
        _text(scene['narration'], f'{name}, narration', rules['max_narration_chars'], errors)
        effective = scene.get('caption', scene['narration'])
        _text(effective, f'{name}, caption', rules['max_caption_chars'], errors)
        seconds = scene['seconds']
        if (isinstance(seconds, bool) or not isinstance(seconds, (int, float))
                or not math.isfinite(seconds) or not rules['min_scene_seconds'] <= seconds <= rules['max_scene_seconds']):
            errors.append(f'{name}, seconds: число від {rules["min_scene_seconds"]} до {rules["max_scene_seconds"]}.')
        else:
            total += seconds
        for field in ('image', 'audio'):
            if field in scene and not path_valid(scene[field]):
                errors.append(f'{name}, {field}: потрібен відносний шлях у папці проєкту до {rules["max_path_chars"]} символів.')
        if 'diagram' in scene and (not isinstance(scene['diagram'], str) or scene['diagram'] not in rules['diagram_ids']):
            errors.append(f'{name}, diagram: невідома схема.')
        if 'storyboard' in scene:
            allowed = rules.get('storyboard_ids', ['autoencoder_demo'])
            if not isinstance(scene['storyboard'], str) or scene['storyboard'] not in allowed:
                errors.append(f'{name}, storyboard: невідомий тип демонстрації.')
            step = scene.get('story_step')
            if isinstance(step, bool) or not isinstance(step, (int, float)) or not math.isfinite(step) or step != int(step) or not 0 <= step <= 5:
                errors.append(f'{name}, story_step: ціле число від 0 до 5.')
        elif 'story_step' in scene:
            errors.append(f'{name}, story_step: спочатку вкажіть storyboard.')
    if 'music' in result and not path_valid(result['music']):
        errors.append('music: потрібен відносний шлях у папці проєкту.')
    try:
        music_source(result)
        if 'soundtrack' in result:
            result['soundtrack'].setdefault('volume', .2)
    except (ValueError, TypeError, AttributeError) as exc:
        errors.append(f'soundtrack: {exc}')
    limit = rules['max_preview_seconds'] if preview else rules['max_total_seconds']
    if total > limit+1e-9:
        errors.append(f'Загальна тривалість {total:g} с перевищує межу {limit} с для {"Preview" if preview else "проєкту"}.')
    if len(json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode('utf-8')) > rules['max_json_bytes']:
        errors.append(f'JSON після додавання стандартних полів перевищує {rules["max_json_bytes"]} байтів.')
    if errors:
        raise ValidationError(errors)
    return result


def load_project(project):
    project = Path(project)
    maximum = load_rules()['max_json_bytes']
    try:
        with project.open('rb') as handle:
            data = handle.read(maximum+1)
    except OSError as exc:
        raise ValidationError(f'Не вдалося прочитати сценарій {project}: {exc.strerror}.') from exc
    if len(data) > maximum:
        raise ValidationError(f'JSON перевищує {maximum} байтів.')
    def nonfinite(value):
        raise ValueError(f'Недопустиме JSON-число: {value}')
    try:
        return json.loads(data.decode('utf-8'), parse_constant=nonfinite)
    except (UnicodeError, ValueError, RecursionError) as exc:
        raise ValidationError(f'Некоректний JSON: {exc}') from exc


def resolve_asset(base, value, label):
    if not path_valid(value) or not value:
        raise ValidationError(f'{label}: некоректний відносний шлях.')
    root = Path(base).resolve()
    try:
        target = (root/value).resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise ValidationError(f'{label}: файл не знайдено або посилання недоступне: {value}.') from exc
    if not target.is_relative_to(root):
        raise ValidationError(f'{label}: файл виходить за межі папки проєкту: {value}.')
    if not target.is_file():
        raise ValidationError(f'{label}: очікується звичайний файл: {value}.')
    try:
        with target.open('rb') as handle:
            handle.read(1)
    except OSError as exc:
        raise ValidationError(f'{label}: файл недоступний для читання: {value}.') from exc
    return target


def check_image(path, label):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(path) as image:
                if image.format not in {'PNG', 'JPEG', 'WEBP', 'GIF', 'BMP', 'TIFF', 'PPM', 'ICO'}:
                    raise ValidationError(f'{label}: підтримуються PNG, JPEG, WebP, GIF, BMP, TIFF, PPM та ICO; виконавчі формати зображень не підтримуються.')
                w, h = image.size
                if w <= 0 or h <= 0 or w*h > load_rules()['max_image_pixels']:
                    raise ValidationError(f'{label}: зображення перевищує межу {load_rules()["max_image_pixels"]} пікселів.')
                image.verify()
            # Some formats only inspect headers in verify(); bounded decoding is
            # needed to reject a truncated body before earlier scenes are encoded.
            with Image.open(path) as image:
                image.load()
    except ValidationError:
        raise
    except (OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValidationError(f'{label}: пошкоджене або непідтримуване зображення.') from exc


def audio_input_args(path):
    """Simple local demuxers only; never interpret a supplied network playlist."""
    form = AUDIO_FORMATS.get(Path(path).suffix.lower())
    if form is None:
        raise ValidationError('Аудіо: підтримуються WAV, MP3, M4A/MP4, AAC, OGG/Opus та FLAC; плейлисти не підтримуються.')
    args = ['-protocol_whitelist', 'file,pipe', '-format_whitelist', ','.join(sorted(set(AUDIO_FORMATS.values()))), '-f', form]
    if form == 'mov':
        args += ['-enable_drefs', '0', '-use_absolute_path', '0']
    return args


def probe_audio(path, deadline=None):
    args = ['ffprobe', '-v', 'error', *audio_input_args(path), '-select_streams', 'a', '-show_entries',
            'stream=codec_type:format=duration', '-of', 'json', str(path)]
    try:
        proc = subprocess.run(args, check=True, capture_output=True, text=True,
                              timeout=remaining(deadline, load_rules()['probe_timeout_seconds']))
        info = json.loads(proc.stdout)
        seconds = float(info.get('format', {}).get('duration', 'nan'))
        if not any(stream.get('codec_type') == 'audio' for stream in info.get('streams', [])) or not math.isfinite(seconds) or seconds <= 0:
            raise ValueError('no finite-duration audio stream')
        return seconds
    except FileNotFoundError as exc:
        raise ValidationError('Для перевірки аудіо потрібен ffprobe у PATH.') from exc
    except subprocess.TimeoutExpired as exc:
        raise ValidationError(f'Перевірка аудіофайла перевищила час: {Path(path).name}.') from exc
    except (subprocess.CalledProcessError, ValueError, TypeError, KeyError) as exc:
        raise ValidationError(f'Непідтримуваний або пошкоджений аудіофайл: {Path(path).name}.') from exc


@dataclass
class ScenePlan:
    index: int
    scene: dict
    seconds: float
    frames: int
    diagram_id: str | None
    image: Path | None
    audio: Path | None
    title: TextLayout
    caption: TextLayout


@dataclass
class ProjectPlan:
    project: Path
    config: dict
    scenes: list[ScenePlan]
    width: int
    height: int
    preview: bool
    music_path: Path | None
    music_kind: str | None
    music_value: str | None
    music_volume: float

    @property
    def total_frames(self):
        return sum(scene.frames for scene in self.scenes)

    @property
    def total_seconds(self):
        return self.total_frames/FPS

    def report(self):
        return {'valid': True, 'project': str(self.project), 'mode': 'Preview' if self.preview else 'Full HD',
                'scenes': len(self.scenes), 'seconds': self.total_seconds, 'frames': self.total_frames,
                'resolution': [self.width, self.height], 'video_encoded': False,
                'checks': ['JSON', 'paths', 'assets', 'duration_budget', 'Pillow_layout'], 'warnings': []}


def enforce_effective_durations(scenes, preview=False):
    rules = load_rules()
    errors = []
    for scene in scenes:
        if not math.isfinite(scene.seconds) or scene.seconds > rules['max_scene_seconds'] or scene.frames < 1:
            errors.append(f'Сцена {scene.index+1}: тривалість із аудіо виходить за межу {rules["max_scene_seconds"]} с.')
    limit = rules['max_preview_seconds'] if preview else rules['max_total_seconds']
    if sum(scene.frames for scene in scenes) > math.floor(limit*FPS):
        errors.append(f'Тривалість із аудіо перевищує межу {limit} с для {"Preview" if preview else "проєкту"}.')
    if errors:
        raise ValidationError(errors)


def preflight(project, preview=False, deadline=None):
    project = Path(project).resolve()
    config = validate_config(load_project(project), preview=preview)
    base = project.parent
    width, height = (360, 640) if preview else (1080, 1920)
    errors, scenes = [], []
    image_checked, audio_seconds = set(), {}
    if any(scene.get('storyboard') and not scene.get('image') for scene in config['scenes']):
        try:
            from storyboards import load_demo
            load_demo()
        except (ImportError, OSError, ValueError, KeyError, TypeError) as exc:
            errors.append(f'Дані покрокової демонстрації недоступні або некоректні: {exc}')
    music_kind, music_value, music_volume = music_source(config)
    music_path = None
    if music_kind == 'file':
        try:
            music_path = resolve_asset(base, config['music'], 'music')
            audio_seconds[music_path] = probe_audio(music_path, deadline)
        except ValidationError as exc:
            errors.extend(exc.errors)
    for index, scene in enumerate(config['scenes']):
        remaining(deadline)
        name = f'Сцена {index+1}'
        image = audio = None
        seconds = float(scene['seconds'])
        if scene.get('image'):
            try:
                image = resolve_asset(base, scene['image'], f'{name}, image')
                if image not in image_checked:
                    check_image(image, f'{name}, image')
                    image_checked.add(image)
            except ValidationError as exc:
                errors.extend(exc.errors)
        if scene.get('audio'):
            try:
                audio = resolve_asset(base, scene['audio'], f'{name}, audio')
                if audio not in audio_seconds:
                    audio_seconds[audio] = probe_audio(audio, deadline)
                seconds = max(seconds, audio_seconds[audio]+.3)
            except ValidationError as exc:
                errors.extend(f'{name}, audio: {error}' for error in exc.errors)
        frames = round(seconds*FPS)
        seconds = frames/FPS
        diagram_id = resolve_diagram(base.name, scene)
        animated = not scene.get('image') and bool(diagram_id or scene.get('storyboard'))
        try:
            title = title_layout(scene['title'], width, height)
            caption = caption_layout(scene.get('caption', scene['narration']), width, height, animated)
        except (ValueError, OSError) as exc:
            errors.append(f'{name}: {exc}')
            continue
        scenes.append(ScenePlan(index, scene, seconds, frames, diagram_id, image, audio, title, caption))
    try:
        enforce_effective_durations(scenes, preview)
    except ValidationError as exc:
        errors.extend(exc.errors)
    if errors:
        raise ValidationError(errors)
    return ProjectPlan(project, config, scenes, width, height, preview,
                       music_path, music_kind, music_value, music_volume)

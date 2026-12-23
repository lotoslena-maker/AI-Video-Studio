"""Shared diagram catalog and deterministic, frame-based scientific animation.

No network calls or paid APIs. The SVG preview uses the same diagram coordinates.
"""
from functools import lru_cache
import json
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryFile
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def load_catalog():
    catalog = json.loads((ROOT / 'docs' / 'diagrams.json').read_text(encoding='utf-8'))
    if catalog.get('schema') != 1:
        raise ValueError('Unsupported diagram catalog schema')
    return catalog


def resolve_diagram(project_id, scene):
    """Own image wins; static requests the original v1.3 background."""
    if scene.get('image'):
        return None
    mode = scene.get('diagram', 'auto')
    diagrams = load_catalog()['diagrams']
    if mode == 'static':
        return None
    if mode == 'auto':
        return project_id if project_id in diagrams else None
    if not isinstance(mode, str) or mode not in diagrams:
        raise ValueError(f'Unknown diagram: {mode!r}')
    return mode


def point_on_path(points, fraction):
    lengths = [math.dist(a, b) for a, b in zip(points, points[1:])]
    distance = min(1.0, max(0.0, fraction)) * sum(lengths)
    for a, b, length in zip(points, points[1:], lengths):
        if length and distance <= length:
            t = distance / length
            return (a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t)
        distance -= length
    return tuple(points[-1])


def arrow_head(points):
    (ax, ay), (bx, by) = points[-2:]
    theta = math.atan2(by-ay, bx-ax)
    return [(bx, by), (bx-7*math.cos(theta-.48), by-7*math.sin(theta-.48)),
            (bx-7*math.cos(theta+.48), by-7*math.sin(theta+.48))]


@lru_cache(maxsize=64)
def get_font(size):
    for path in ('C:/Windows/Fonts/arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVuSans.ttf'):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    raise RuntimeError('Install a Unicode font such as DejaVu Sans')


class DiagramFrames:
    def __init__(self, diagram_id, width, height, scene_index=0):
        catalog = load_catalog()
        self.diagram = catalog['diagrams'][diagram_id]
        self.p = catalog['palette']
        self.width, self.height = width, height
        self.scale = min(width/360, height/640)
        self.dx, self.dy = (width-360*self.scale)/2, (height-640*self.scale)/2
        self.scene_index = scene_index
        self.base = Image.new('RGB', (width, height), self.p['bg'])
        draw = ImageDraw.Draw(self.base)
        for flow in self.diagram['flows']:
            points = flow['points']
            draw.line([self.xy(*p) for p in points], fill=self.p['line'], width=self.px(1.5), joint='curve')
            draw.polygon([self.xy(*p) for p in arrow_head(points)], fill=self.p['line'])
        for shape in self.diagram['shapes']:
            if shape['type'] == 'rect':
                draw.rounded_rectangle(self.bounds(shape['x'], shape['y'], shape['w'], shape['h']), radius=self.px(shape['r']), fill=shape['fill'], outline=shape['stroke'], width=self.px(1))
            elif shape['type'] == 'text':
                self.label(draw, shape['x'], shape['y'], shape['text'], shape['size'], shape['fill'])
        self.label(draw, 180, 122, self.diagram['detail'], 10.5, self.p['muted'], max_width=338)
        self.label(draw, 180, 502, self.diagram['footer'], 10, self.p['muted'], max_width=338)

    def px(self, n):
        return max(1, round(n*self.scale))

    def xy(self, x, y):
        return (round(self.dx+x*self.scale), round(self.dy+y*self.scale))

    def bounds(self, x, y, w, h):
        return (*self.xy(x,y), *self.xy(x+w,y+h))

    def label(self, draw, x, y, text, size, color, max_width=None):
        font = get_font(self.px(size))
        if max_width:
            actual = draw.textlength(text, font=font)
            if actual > max_width*self.scale:
                font = get_font(max(8, int(font.size*max_width*self.scale/actual)))
        draw.text(self.xy(x,y), text, font=font, anchor='mm', fill=color)

    def frame(self, elapsed):
        im = self.base.copy()
        draw = ImageDraw.Draw(im)
        period = self.diagram['period']
        phase = (elapsed/period + self.scene_index*0.13) % 1
        for flow in self.diagram['flows']:
            x,y = point_on_path(flow['points'], (phase+flow['phase']) % 1)
            draw.ellipse(self.bounds(x-4.6,y-4.6,9.2,9.2), fill=self.p['teal'], outline=self.p['cyan'], width=self.px(1))
            draw.ellipse(self.bounds(x-2,y-2,4,4), fill=self.p['gold'])
        if 'scan' in self.diagram:
            scan = self.diagram['scan']
            n, cell = scan['positions'], scan['cell']
            k = min(n*n-1, int(phase*n*n))
            row, col = divmod(k, n)
            x, y = scan['input']; x+=col*cell; y+=row*cell
            side = scan['window']*cell-2
            draw.rounded_rectangle(self.bounds(x-2,y-2,side+4,side+4),radius=self.px(4),outline=self.p['gold'],width=self.px(3))
            x,y = scan['output']; x+=col*cell; y+=row*cell
            draw.rounded_rectangle(self.bounds(x,y,cell-2,cell-2),radius=self.px(3),fill='#B2872A',outline=self.p['gold'],width=self.px(2))
        return im


def run_frames(args, animation, frame_count, fps):
    """Stream raw RGB frames to FFmpeg; no large PNG sequences on disk."""
    cmd = [str(x) for x in args]
    with TemporaryFile() as errors:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=errors)
        try:
            for index in range(frame_count):
                proc.stdin.write(animation.frame(index/fps).tobytes())
            proc.stdin.close()
            code = proc.wait()
        except BrokenPipeError:
            # Surface the real FFmpeg error, not just EPIPE.
            proc.stdin.close()
            code = proc.wait()
            errors.seek(0)
            raise RuntimeError('FFmpeg stopped reading frames: '+errors.read().decode('utf-8','replace'))
        except BaseException:
            proc.kill()
            proc.wait()
            raise
        if code:
            errors.seek(0)
            raise RuntimeError(f'FFmpeg failed ({code}): '+errors.read().decode('utf-8','replace'))

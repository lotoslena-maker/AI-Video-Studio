"""Original procedural instrumental music, shared with docs/music.js.

Only the Python standard library is needed. No network, samples, or paid APIs.
The base motif is authored for this project, not taken from existing songs.
"""
from array import array
from functools import lru_cache
import argparse
import json
import math
from pathlib import Path
import sys
import wave

ROOT = Path(__file__).resolve().parent
STYLES = ('ambient', 'technology', 'science', 'cinematic')
DEFAULT_VOLUME = 0.2
MAX_SECONDS = 14400  # bounded work, supports long lessons


@lru_cache(maxsize=1)
def load_music_catalog():
    catalog = json.loads((ROOT / 'docs' / 'soundtracks.json').read_text(encoding='utf-8'))
    if catalog['schema'] != 1 or set(catalog['styles']) != set(STYLES):
        raise ValueError('Unsupported soundtrack catalog')
    return catalog


def soundtrack_options(config):
    """Validate optional JSON; preserve the previous default of no music."""
    if 'soundtrack' not in config:
        return None
    value = config['soundtrack']
    if not isinstance(value, dict) or value.get('style') not in STYLES:
        raise ValueError('soundtrack.style must be ambient, technology, science or cinematic')
    volume = value.get('volume', DEFAULT_VOLUME)
    if isinstance(volume, bool) or not isinstance(volume, (int, float)) or not math.isfinite(volume) or not 0 <= volume <= 1:
        raise ValueError('soundtrack.volume must be a finite number from 0 to 1')
    return value['style'], float(volume)


def music_source(config):
    """User-supplied file takes priority; do not alter legacy mixing."""
    settings = soundtrack_options(config)
    if config.get('music'):
        return 'file', config['music'], 0.12
    if settings:
        return 'generated', settings[0], settings[1]
    return None, None, 0.0


def generated_mix_filter(volume):
    # Keep the original voice/audio stream and protect peaks from clipping.
    if isinstance(volume, bool) or not isinstance(volume, (int, float)) or not math.isfinite(volume) or not 0 <= volume <= 1:
        raise ValueError('Invalid music volume')
    return (f'[1:a]aresample=48000,volume={volume:.6f}[m];'
            '[0:a][m]amix=inputs=2:duration=first:normalize=0:dropout_transition=0,'
            'alimiter=limit=0.95:level=0:latency=1[a]')


def _voice(left, right, rate, start, duration, note, gain, pan, harmonics, attack, release):
    if not gain or duration <= 0:
        return
    first = round(start * rate)
    length = min(round(duration * rate), len(left) - first)
    if length <= 1:
        return
    omega = math.tau * 440 * 2 ** ((note - 69) / 12) / rate
    a, r = max(1, round(attack * rate)), max(1, round(release * rate))
    l, rr = gain * math.sqrt((1 - pan) / 2), gain * math.sqrt((1 + pan) / 2)
    h1, h2, h3 = harmonics
    sin = math.sin
    for i in range(length):
        env = min(1.0, i / a, (length - 1 - i) / r)
        phase = omega * i
        v = env * (h1 * sin(phase) + h2 * sin(2 * phase) + h3 * sin(3 * phase))
        left[first+i] += v * l
        right[first+i] += v * rr


def _bar(spec, chord, rate):
    beat = 60 / spec['bpm']
    n = round(4 * beat * rate)
    left, right = array('f', [0.0]) * n, array('f', [0.0]) * n
    spread = spec['spread']
    for j, note in enumerate(chord[1:]):
        _voice(left, right, rate, 0, 4*beat, note, spec['pad_gain']/4,
               (-1 if j % 2 == 0 else 1)*spread, [1,.12,.03], .45, .48)
    _voice(left, right, rate, 0, 4*beat, chord[0]-12, spec['bass_gain'], 0, [1,.09,0], .10, .25)
    for j, (start, index, span) in enumerate(spec['notes']):
        length = span*beat
        _voice(left, right, rate, start*beat, length, chord[index]+12, spec['pluck_gain'],
               (-1 if j % 2 == 0 else 1)*spread, spec['harmonics'], .025, min(.28,length*.75))
    if spec['pulse_gain']:
        for start in (0, 1, 2, 3):
            _voice(left, right, rate, start*beat, .16, 34, spec['pulse_gain'], 0, [1,.06,0], .008, .13)
    return left, right


@lru_cache(maxsize=4)
def _loop(style):
    catalog = load_music_catalog()
    spec = catalog['styles'][style]
    rate = catalog['sample_rate']
    left, right = array('f'), array('f')
    for chord in spec['chords']:
        l, r = _bar(spec, chord, rate)
        left.extend(l)
        right.extend(r)
    # Same peak scaling in Python and browser. Leave ample headroom for speech.
    peak = max(max(map(abs, left)), max(map(abs, right)), 1e-9)
    scale = .70 / peak
    return left, right, scale, rate


def write_soundtrack(path, style, seconds):
    """Write stereo PCM WAV, exact to one sample, with end-to-end fades.

    The 4-bar motif repeats; memory usage is independent of requested duration.
    Gain is applied later by FFmpeg (or by the HTML audio preview control).
    """
    if style not in STYLES:
        raise ValueError('Unknown music style')
    if isinstance(seconds, bool) or not isinstance(seconds, (int, float)) or not math.isfinite(seconds) or not 0 < seconds <= MAX_SECONDS:
        raise ValueError(f'Music duration must be > 0 and <= {MAX_SECONDS} seconds')
    left, right, scale, rate = _loop(style)
    frames = max(1, round(seconds * rate))
    attack = max(1, min(round(.6*rate), frames//3))
    release = max(1, min(round(1.5*rate), frames//2))
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(rate)
        for first in range(0, frames, 8192):
            block = array('h')
            for i in range(first, min(first+8192, frames)):
                gain = scale * min(1.0, i/attack, (frames-1-i)/release)
                j = i % len(left)
                block.append(round(32767 * left[j] * gain))
                block.append(round(32767 * right[j] * gain))
            if sys.byteorder != 'little':
                block.byteswap()
            out.writeframesraw(block.tobytes())
    return path


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Generate original background music (WAV only)')
    parser.add_argument('style', choices=STYLES)
    parser.add_argument('seconds', type=float)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    print(write_soundtrack(args.output, args.style, args.seconds))

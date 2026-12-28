"""One Pillow text layout implementation for validation and rendering."""
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import textwrap
from PIL import Image, ImageDraw, ImageFont


@lru_cache(maxsize=128)
def font(size):
    for path in (Path('C:/Windows/Fonts/arial.ttf'),
                 Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.truetype('DejaVuSans.ttf', size)


@dataclass(frozen=True)
class TextLayout:
    text: str
    font_size: int
    height: float
    y: float
    spacing: int


def _wrap(draw, text, face, width):
    lines, line = [], ''
    for word in text.split():
        candidate = (line + ' ' + word).strip()
        if draw.textlength(candidate, font=face) > width and line:
            lines.append(line)
            line = word
        else:
            line = candidate
    if line:
        lines.append(line)
    return lines


def title_layout(title, width, height):
    draw = ImageDraw.Draw(Image.new('RGB', (1, 1)))
    size = width // 17
    text = textwrap.fill(title, 24)
    y = height*.085
    box = draw.multiline_textbbox((width/2, y), text, font=font(size), spacing=4, anchor='mm', align='center')
    if box[0] < width*.03 or box[2] > width*.97 or box[1] < 0 or box[3] > height*.17:
        raise ValueError('Заголовок не вміщується у верхню область; скоротіть його.')
    return TextLayout(text, size, box[3] - box[1], y, 4)


def caption_layout(caption, width, height, animated=False):
    """Validate exact font metrics; character count alone does not imply fit."""
    draw = ImageDraw.Draw(Image.new('RGB', (1, 1)))
    spacing = width // 80
    sizes = range(width // 24, max(9, width // 32) - 1, -1) if animated else (width // 24,)
    for size in sizes:
        face = font(size)
        lines = _wrap(draw, caption, face, width * .84)
        text = '\n'.join(lines)
        box = draw.multiline_textbbox((0, 0), text, font=face, spacing=spacing)
        text_height = box[3] - box[1] if lines else 0
        if text_height <= height * (.125 if animated else .45) and all(
                draw.textlength(line, font=face) <= width * .86 for line in lines):
            y = height * (.895 if animated else .88) - text_height / 2
            # The ascent anchor and padded background must both fit. Long static
            # captions move upward instead of silently running below the frame.
            relative = draw.multiline_textbbox((width/2, 0), text, font=face,
                                               spacing=spacing, anchor='ma', align='center')
            y = min(y, height*.98-max(text_height+width*.05, relative[3]))
            top = min(y-width*.035, y+relative[1])
            bottom = max(y+text_height+width*.05, y+relative[3])
            if top >= height*(.8 if animated else .17) and bottom <= height*.99:
                return TextLayout(text, size, text_height, y, spacing)
    raise ValueError('Субтитри не вміщуються в кадр; скоротіть текст або поділіть сцену.')


def draw_caption(overlay, layout, width, height):
    if not layout.text:
        return
    draw = ImageDraw.Draw(overlay)
    y, th = layout.y, layout.height
    draw.rounded_rectangle((width*.05, y-width*.035, width*.95, y+th+width*.05),
                           radius=width//40, fill=(15, 23, 42, 235))
    draw.multiline_text((width/2, y), layout.text, font=font(layout.font_size),
                        fill='white', anchor='ma', align='center', spacing=layout.spacing)

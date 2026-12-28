"""Data-backed six-stage autoencoder visuals, using Pillow and recorded data only.

No training, network access, audio generation or subprocesses occur in this module.
The shared JSON comes from the project's earlier synthetic NumPy experiment.
"""
from functools import lru_cache
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw
from science import get_font

ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / 'docs' / 'data' / 'autoencoder-demo.json'
BG = '#0F172A'
PANEL = '#14243B'
LINE = '#294660'
INK = '#EDF7FF'
MUTED = '#A5B9CC'
CYAN = '#5CE6F9'
GOLD = '#F9C250'
RED = '#F9755F'


def _finite(value):
    return type(value) in (int, float) and math.isfinite(value)


@lru_cache(maxsize=1)
def load_demo():
    """Validate the packaged experiment before using it as instructional evidence."""
    if DATA_PATH.stat().st_size > 200_000:
        raise ValueError('Демонстраційні дані автоенкодера завеликі.')
    data = json.loads(DATA_PATH.read_text(encoding='utf-8'))
    def matrix(value):
        return (isinstance(value, list) and len(value) == 16 and
                all(isinstance(row, list) and len(row) == 16 and
                    all(_finite(x) and 0 <= x <= 1 for x in row) for row in value))
    if not matrix(data.get('input')) or not matrix(data.get('reconstruction')):
        raise ValueError('Очікуються вхід і реконструкція 16 × 16 із числами 0..1.')
    if not isinstance(data.get('latent'), list) or len(data['latent']) != 8 or not all(map(_finite, data['latent'])):
        raise ValueError('Очікується латентний код із восьми скінченних чисел.')
    hidden = data.get('encoder_hidden')
    if not isinstance(hidden, list) or len(hidden) != 64 or not all(_finite(x) and -1 <= x <= 1 for x in hidden):
        raise ValueError('Очікуються 64 активації енкодера tanh.')
    points = data.get('checkpoints')
    if (not isinstance(points, list) or len(points) < 2 or
        any(not isinstance(cp, dict) or not matrix(cp.get('reconstruction')) or
            not _finite(cp.get('step')) or not _finite(cp.get('loss')) or cp['loss'] < 0 for cp in points)):
        raise ValueError('Неправильні збережені кроки навчання автоенкодера.')
    steps = [cp['step'] for cp in points]
    if steps[0] != 0 or any(b <= a for a, b in zip(steps, steps[1:])):
        raise ValueError('Кроки навчання мають бути впорядковані.')
    curve = data.get('loss_curve')
    if (not isinstance(curve, list) or len(curve) < 2 or
        any(not isinstance(p, list) or len(p) != 2 or not all(map(_finite, p)) or p[1] < 0 for p in curve)):
        raise ValueError('Неправильна крива помилки навчання.')
    actual = sum((a-b)**2 for ra, rb in zip(data['input'], data['reconstruction']) for a, b in zip(ra, rb))/256
    if not _finite(data.get('sample_mse')) or abs(actual-data['sample_mse']) > 1e-6:
        raise ValueError('MSE зображення не збігається зі збереженими даними.')
    return data


class AutoencoderStoryFrames:
    """360×640 design scaled to output; title/caption strips stay unobstructed."""
    def __init__(self, width, height, step, duration):
        if not _finite(step) or step != int(step) or not 0 <= step <= 5:
            raise ValueError('story_step має бути цілим числом від 0 до 5.')
        if not _finite(duration) or duration <= 0:
            raise ValueError('Тривалість демонстрації має бути додатною.')
        if type(width) is not int or type(height) is not int or min(width, height) < 100:
            raise ValueError('Неправильний розмір кадру демонстрації.')
        self.width, self.height, self.step, self.duration = width, height, int(step), duration
        self.scale = min(width/360, height/640)
        self.dx, self.dy = (width-360*self.scale)/2, (height-640*self.scale)/2
        self.data = load_demo()
        self.base = self.frame(0)

    def xy(self, x, y):
        return (round(self.dx+x*self.scale), round(self.dy+y*self.scale))

    def box(self, coords):
        return (*self.xy(coords[0], coords[1]), *self.xy(coords[2], coords[3]))

    def text(self, draw, x, y, label, size=13, fill=INK, anchor='mm'):
        draw.text(self.xy(x, y), str(label), font=get_font(max(8, round(size*self.scale))), fill=fill, anchor=anchor)

    def rect(self, draw, box, fill=PANEL, outline=LINE, radius=10):
        draw.rounded_rectangle(self.box(box), radius=max(1, round(radius*self.scale)),
                               fill=fill, outline=outline, width=max(1, round(self.scale)))

    def arrow(self, draw, start, end, fill=CYAN):
        draw.line([self.xy(*start), self.xy(*end)], fill=fill, width=max(1, round(2*self.scale)))
        theta=math.atan2(end[1]-start[1], end[0]-start[0])
        pts=[end,(end[0]-7*math.cos(theta-.5), end[1]-7*math.sin(theta-.5)),
             (end[0]-7*math.cos(theta+.5), end[1]-7*math.sin(theta+.5))]
        draw.polygon([self.xy(*p) for p in pts], fill=fill)

    def grid(self, draw, values, x, y, size, error=False):
        rows, cols=len(values),len(values[0]); cell=size/cols
        self.rect(draw,(x-4,y-4,x+size+4,y+size+4),fill='#081524',radius=7)
        tint=(249,117,95) if error else (92,230,249)
        for row in range(rows):
            for col in range(cols):
                value=max(0.,min(1.,float(values[row][col])*(3 if error else 1)))
                color=tuple(round(a+(b-a)*value) for a,b in zip((12,28,44),tint))
                draw.rectangle(self.box((x+col*cell+.6,y+row*cell+.6,
                                           x+(col+1)*cell-.6,y+(row+1)*cell-.6)),fill=color)

    def frame(self, elapsed):
        if not _finite(elapsed):
            raise ValueError('Час кадру має бути скінченним числом.')
        im=Image.new('RGB',(self.width,self.height),BG); d=ImageDraw.Draw(im)
        p=max(0.,min(1.,elapsed/self.duration)); data=self.data
        self.rect(d,(12,112,348,516),outline=LINE,radius=16)
        labels=('КОНКРЕТНИЙ ВХІД','КОДУВАННЯ','ЛАТЕНТНИЙ КОД','РЕКОНСТРУКЦІЯ','ЗБЕРЕЖЕНІ КРОКИ НАВЧАННЯ','ПЕРЕВІРКА РЕЗУЛЬТАТУ')
        self.text(d,180,133,labels[self.step],12,CYAN)
        if self.step == 0:
            self.grid(d,data['input'],70,174,220)
            self.text(d,180,425,'16 × 16 = 256 значень',17)
            self.text(d,180,451,'Яскравість пікселя: від 0 до 1',12,MUTED)
            row=min(15,int(p*16)); y=174+row*220/16
            d.rectangle(self.box((69,y,291,y+220/16)),outline=GOLD,width=max(1,round(2*self.scale)))
            self.text(d,180,483,'Синтетична цифра 8',12,GOLD)
        elif self.step == 1:
            self.text(d,80,173,'Вхід: 256',13); self.text(d,280,173,'Активації: 64',12)
            self.grid(d,data['input'],25,194,110)
            hidden=[[(v+1)/2 for v in data['encoder_hidden'][i:i+8]] for i in range(0,64,8)]
            self.grid(d,hidden,225,194,110)
            self.arrow(d,(146,249),(214,249))
            self.text(d,180,335,'Енкодер: 256 → 64 → 8',17,GOLD)
            self.text(d,180,363,'Кольори справа показують tanh-активації',10,MUTED)
            self.text(d,180,380,'Їхня шкала: −1 … 1',11,MUTED)
            self.arrow(d,(180,398),(180,427))
            for i,z in enumerate(data['latent']):
                x=34+i*41; self.rect(d,(x-12,440,x+12,467),fill='#344051' if z<0 else '#445434',radius=4)
                self.text(d,x,453,f'z{i+1}',10,GOLD if z>=0 else CYAN)
            self.text(d,180,489,'Вісім компонентів спільного подання',11,MUTED)
        elif self.step == 2:
            self.text(d,180,173,'Значення коду цього зображення',13)
            max_z=max(max(abs(x) for x in data['latent']),1e-9)
            d.line([self.xy(24,310),self.xy(336,310)],fill=MUTED,width=max(1,round(self.scale)))
            self.text(d,19,310,'0',9,MUTED)
            for i,z in enumerate(data['latent']):
                x=34+i*41; y=310-z/max_z*104
                self.rect(d,(x-12,min(y,310),x+12,max(y,310)+1),fill=GOLD if z>=0 else CYAN,outline=None,radius=2)
                self.text(d,x,443,f'z{i+1}',10)
                self.text(d,x,464,f'{z:.2f}',9,MUTED)
            self.text(d,180,492,'Це не вісім окремих підписаних властивостей',10,MUTED)
        elif self.step == 3:
            self.text(d,180,174,'Код 8 → декодер → 256 значень',14,GOLD)
            self.grid(d,data['reconstruction'],70,203,220)
            self.text(d,180,452,'Відновлене зображення',16)
            self.text(d,180,479,'Реконструкція наближена',12,MUTED)
        elif self.step == 4:
            cps=data['checkpoints']; cp=cps[min(len(cps)-1,int(p*len(cps)))]
            self.text(d,180,166,f"Крок {cp['step']} із {cps[-1]['step']}",15,GOLD)
            self.grid(d,cp['reconstruction'],115,187,130)
            self.text(d,180,341,'MSE на навчальній вибірці',12,MUTED)
            self.text(d,180,363,f"{cp['loss']:.4f}",20,CYAN)
            curve=data['loss_curve']; ymax=max(v for _,v in curve)*1.08
            self.arrow(d,(43,469),(323,469),LINE); self.arrow(d,(43,469),(43,393),LINE)
            pts=[self.xy(43+x/cps[-1]['step']*275,469-v/ymax*70) for x,v in curve if x<=cp['step']]
            if len(pts)>1:d.line(pts,fill=CYAN,width=max(1,round(2*self.scale)))
            if pts:
                x,y=pts[-1];r=max(2,round(3*self.scale));d.ellipse((x-r,y-r,x+r,y+r),fill=GOLD)
            self.text(d,180,492,'Показано записані результати, не нове навчання',10,MUTED)
        else:
            self.text(d,94,174,'Вхід',13);self.text(d,266,174,'Реконструкція',12)
            self.grid(d,data['input'],34,194,120);self.grid(d,data['reconstruction'],206,194,120)
            error=[[abs(a-b) for a,b in zip(ra,rb)] for ra,rb in zip(data['input'],data['reconstruction'])]
            self.grid(d,error,39,359,96,error=True)
            self.text(d,87,477,'Різниця ×3',10,RED)
            self.text(d,234,374,'MSE цього зображення',10,MUTED)
            self.text(d,234,402,f"{data['sample_mse']:.4f}",23,GOLD)
            self.text(d,234,443,'256 → 8 компонентів',11)
            self.text(d,234,466,'Не гарантія стискання',10,MUTED)
            self.text(d,234,482,'файлу у 32 рази',10,MUTED)
        return im

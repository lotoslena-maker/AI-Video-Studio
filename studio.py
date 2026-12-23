import argparse, json, shutil, subprocess, tempfile, textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps
from science import DiagramFrames, resolve_diagram, run_frames
from music import music_source, write_soundtrack, generated_mix_filter

ROOT = Path(__file__).resolve().parent

def run(args, **kw):
    subprocess.run([str(a) for a in args], check=True, **kw)

def font(size):
    for p in [Path('C:/Windows/Fonts/arial.ttf'), Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')]:
        if p.exists(): return ImageFont.truetype(str(p), size)
    return ImageFont.truetype('DejaVuSans.ttf', size)

def duration(p):
    return float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(p)], text=True).strip())

def render(project, out, piper_model=None, preview=False):
    cfg=json.loads(project.read_text(encoding='utf-8')); base=project.parent
    music_kind, music_value, music_volume = music_source(cfg)
    w,h=(360,640) if preview else (1080,1920); fps=30
    out.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp=Path(tmp); clips=[]
        for i,s in enumerate(cfg['scenes']):
            sec=float(s.get('seconds',8)); assert sec>0
            narration=s.get('narration',''); audio=None
            if s.get('audio'): audio=base/s['audio']
            elif piper_model and narration:
                audio=tmp/f'voice{i}.wav'
                run(['piper','--model',piper_model,'--output_file',audio],input=narration.encode('utf-8'))
            if audio: sec=max(sec,duration(audio)+0.3)
            frames=round(sec*fps); sec=frames/fps
            diagram_id = resolve_diagram(base.name, s)
            animation = None
            if s.get('image'):
                im=ImageOps.fit(Image.open(base/s['image']).convert('RGB'),(w,h))
            elif diagram_id:
                animation = DiagramFrames(diagram_id, w, h, i)
                im = animation.base
            elif base.name == 'autoencoder':
                im=Image.new('RGB',(w,h),'#0F172A'); d=ImageDraw.Draw(im)
                for j in range(5):
                    count=[7,5,2,5,7][j]; y=int(h*(.24+j*.12)); xs=[int(w*(k+1)/(count+1)) for k in range(count)]
                    if j:
                        for x in xs:
                            for px in prev: d.line((px,py,x,y),fill='#24536b',width=max(1,w//360))
                    for x in xs:
                        r=w//45; d.ellipse((x-r,y-r,x+r,y+r),fill='#FBBF24' if j==2 else '#22D3EE')
                    prev,py=xs,y
            else:
                # Neutral placeholder for topics without a supplied illustration.
                im=Image.new('RGB',(w,h),'#0F172A'); d=ImageDraw.Draw(im)
                d.text((w/2,h/2),f'{i+1:02d} / {len(cfg["scenes"]):02d}',font=font(w//11),fill='#FBBF24',anchor='mm')
            d=ImageDraw.Draw(im); title=s.get('title',cfg.get('title',''))
            d.rectangle((0,0,w,int(h*.17)),fill='#0F172A')
            d.multiline_text((w/2,h*.085),textwrap.fill(title,24),font=font(w//17),fill='#67E8F9',anchor='mm',align='center')
            img=tmp/f'img{i}.png'
            if animation is None: im.save(img)
            # Separate subtitle overlay, so the text does not move with the image.
            overlay=Image.new('RGBA',(w,h)); d=ImageDraw.Draw(overlay)
            caption=s.get('caption',narration); f=font(w//24)
            lines=[]; line=''
            for word in caption.split():
                candidate=(line+' '+word).strip()
                if d.textlength(candidate,font=f)>w*.84 and line: lines.append(line); line=word
                else: line=candidate
            if line: lines.append(line)
            if lines and animation is not None:
                # Keep labels / formulas above the dedicated caption strip.
                for size in range(w//24, max(9, w//32)-1, -1):
                    f=font(size); lines=[]; line=''
                    for word in caption.split():
                        candidate=(line+' '+word).strip()
                        if d.textlength(candidate,font=f)>w*.84 and line: lines.append(line); line=word
                        else: line=candidate
                    if line: lines.append(line)
                    txt='\n'.join(lines); box=d.multiline_textbbox((0,0),txt,font=f,spacing=w//80)
                    th=box[3]-box[1]
                    if th<=h*.125 and all(d.textlength(x,font=f)<=w*.86 for x in lines): break
                else: raise ValueError('Caption too long for scientific diagram; split into scenes')
            if lines:
                txt='\n'.join(lines); box=d.multiline_textbbox((0,0),txt,font=f,spacing=w//80); th=box[3]-box[1]
                if th>h*.45: raise ValueError('Caption too long; split into scenes')
                y=h*(.895 if animation is not None else .88)-th/2; d.rounded_rectangle((w*.05,y-w*.035,w*.95,y+th+w*.05),radius=w//40,fill=(15,23,42,235))
                d.multiline_text((w/2,y),txt,font=f,fill='white',anchor='ma',align='center',spacing=w//80)
            ov=tmp/f'ov{i}.png'; overlay.save(ov)
            clip=tmp/f'clip{i}.mp4'; fade=min(.3,sec/3)
            vf=f"[0:v]scale={w*2}:{h*2},zoompan=z='1+0.06*on/{max(1,frames-1)}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={frames}:s={w}x{h}:fps={fps}[bg];[bg][1:v]overlay=0:0,fade=t=in:st=0:d={fade},fade=t=out:st={sec-fade}:d={fade},format=yuv420p[v]"
            if animation is not None:
                vf=f"[0:v][1:v]overlay=0:0,fade=t=in:st=0:d={fade},fade=t=out:st={sec-fade}:d={fade},format=yuv420p[v]"
                args=['ffmpeg','-v','error','-y','-filter_complex_threads','1','-f','rawvideo','-pixel_format','rgb24','-video_size',f'{w}x{h}','-framerate',str(fps),'-i','pipe:0','-i',ov]
            else:
                args=['ffmpeg','-v','error','-y','-filter_complex_threads','1','-i',img,'-i',ov]
            args+=['-i',audio] if audio else ['-f','lavfi','-i','anullsrc=r=48000:cl=stereo']
            args+=['-filter_complex',vf,'-map','[v]','-map','2:a','-af','apad','-t',str(sec),'-c:v','libx264','-preset','fast','-crf','20','-c:a','aac','-ar','48000','-ac','2',clip]
            if animation is not None:
                run_frames(args, animation, frames, fps)
            else:
                run(args)
            clips.append(clip); print(f'Scene {i+1}: {sec:.2f}s')
        if not clips: raise ValueError('No scenes')
        listing=tmp/'concat.txt'; listing.write_text(''.join(f"file '{p.as_posix()}'\n" for p in clips),encoding='utf-8')
        joined=tmp/'joined.mp4'; run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',listing,'-c','copy',joined])
        if music_kind == 'generated' and music_volume > 0:
            # Match the final joined media duration (including optional voice extensions).
            track = write_soundtrack(tmp/'soundtrack.wav', music_value, duration(joined))
            run(['ffmpeg','-v','error','-y','-i',joined,'-i',track,'-filter_complex',generated_mix_filter(music_volume),'-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-ar','48000','-movflags','+faststart',out])
        elif music_kind == 'file':
            run(['ffmpeg','-v','error','-y','-i',joined,'-stream_loop','-1','-i',base/cfg['music'],'-filter_complex','[1:a]volume=0.12[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-movflags','+faststart',out])
        else: run(['ffmpeg','-v','error','-y','-i',joined,'-c','copy','-movflags','+faststart',out])
    print(out)

if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('project',nargs='?',type=Path); p.add_argument('--all',action='store_true'); p.add_argument('--preview',action='store_true'); p.add_argument('--piper-model',type=Path); a=p.parse_args()
    if not shutil.which('ffmpeg') or not shutil.which('ffprobe'): p.error('Install FFmpeg and add it to PATH')
    projects=sorted((ROOT/'projects').glob('*/script.json')) if a.all else [a.project or ROOT/'projects/autoencoder/script.json']
    for project in projects: render(project.resolve(),ROOT/'output'/f'{project.parent.name}{"_preview" if a.preview else ""}.mp4',a.piper_model,a.preview)

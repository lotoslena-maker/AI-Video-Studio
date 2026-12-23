/* Original procedural music preview. Same motif and synthesis as music.py.
 * No autoplay, no network audio, no paid services. */
(function (root) {
  'use strict';
  const STYLES = ['ambient','technology','science','cinematic'];
  const DEFAULT_VOLUME = .2;
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  // Python's round uses ties-to-even. Keep sample lengths consistent.
  function round(x){const n=Math.floor(x),f=x-n;return f===.5?(n%2===0?n:n+1):Math.round(x);}
  function options(config) {
    if(!Object.prototype.hasOwnProperty.call(config,'soundtrack'))return null;
    const s=config.soundtrack;
    if(!s||typeof s!=='object'||Array.isArray(s)||!STYLES.includes(s.style))throw Error('Невідомий стиль музики.');
    const v=Object.prototype.hasOwnProperty.call(s,'volume')?s.volume:DEFAULT_VOLUME;
    if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)throw Error('Гучність музики: число від 0 до 1.');
    return {style:s.style,volume:v};
  }
  function voice(left,right,rate,start,duration,note,gain,pan,harmonics,attack,release){
    if(!gain||duration<=0)return;
    const first=round(start*rate),length=Math.min(round(duration*rate),left.length-first);
    if(length<=1)return;
    const omega=2*Math.PI*440*2**((note-69)/12)/rate;
    const a=Math.max(1,round(attack*rate)),r=Math.max(1,round(release*rate));
    const l=gain*Math.sqrt((1-pan)/2),rr=gain*Math.sqrt((1+pan)/2),[h1,h2,h3]=harmonics;
    for(let i=0;i<length;i++){
      const env=Math.min(1,i/a,(length-1-i)/r),phase=omega*i;
      const v=env*(h1*Math.sin(phase)+h2*Math.sin(2*phase)+h3*Math.sin(3*phase));
      left[first+i]+=v*l;right[first+i]+=v*rr;
    }
  }
  function buildLoop(catalog,style){
    if(catalog.schema!==1||!STYLES.includes(style)||!catalog.styles[style])throw Error('Каталог музики недоступний.');
    const rate=catalog.sample_rate,s=catalog.styles[style],beat=60/s.bpm,n=round(4*beat*rate);
    const left=new Float32Array(n*s.chords.length),right=new Float32Array(left.length);
    s.chords.forEach((chord,k)=>{
      const l=left.subarray(k*n,(k+1)*n),r=right.subarray(k*n,(k+1)*n),spread=s.spread;
      chord.slice(1).forEach((note,j)=>voice(l,r,rate,0,4*beat,note,s.pad_gain/4,(j%2===0?-1:1)*spread,[1,.12,.03],.45,.48));
      voice(l,r,rate,0,4*beat,chord[0]-12,s.bass_gain,0,[1,.09,0],.10,.25);
      s.notes.forEach(([start,index,span],j)=>{
        const length=span*beat;
        voice(l,r,rate,start*beat,length,chord[index]+12,s.pluck_gain,(j%2===0?-1:1)*spread,s.harmonics,.025,Math.min(.28,length*.75));
      });
      if(s.pulse_gain)for(let start=0;start<4;start++)voice(l,r,rate,start*beat,.16,34,s.pulse_gain,0,[1,.06,0],.008,.13);
    });
    let peak=1e-9;
    for(let i=0;i<left.length;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
    return {left,right,scale:.70/peak,rate};
  }
  function wav(loop,seconds){
    if(!Number.isFinite(seconds)||seconds<=0||seconds>30)throw Error('Попередній перегляд: максимум 30 секунд.');
    const {left,right,scale,rate}=loop,frames=Math.max(1,round(seconds*rate)),size=frames*4;
    const attack=Math.max(1,Math.min(round(.6*rate),Math.floor(frames/3))),release=Math.max(1,Math.min(round(1.5*rate),Math.floor(frames/2)));
    const b=new ArrayBuffer(44+size),v=new DataView(b);
    function ascii(offset,s){for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));}
    ascii(0,'RIFF');v.setUint32(4,36+size,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,size,true);
    for(let i=0;i<frames;i++){
      const gain=scale*Math.min(1,i/attack,(frames-1-i)/release),j=i%left.length;
      v.setInt16(44+i*4,round(32767*left[j]*gain),true);v.setInt16(46+i*4,round(32767*right[j]*gain),true);
    }
    return b;
  }
  const api={STYLES,DEFAULT_VOLUME,options,buildLoop,wav};
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.MusicEngine=api;
  if(typeof document==='undefined')return;
  const el=id=>document.getElementById(id);
  if(typeof display!=='function'||!el('music'))return;
  const projectPanel=el('music').closest('section');
  if(!projectPanel||el('soundtrackPanel'))return;
  const panel=document.createElement('section');panel.id='soundtrackPanel';panel.className='panel';panel.setAttribute('aria-labelledby','soundtrackHeading');
  panel.innerHTML=`<div class="bar"><div><h2 id="soundtrackHeading">01B · Фонова музика</h2><small>Оригінальний інструментальний синтез · без вокалу, API та зовнішніх аудіофайлів.</small></div><span class="pill">4 стилі · локальний синтез</span></div><div class="soundtrack-grid"><div class="field"><label for="soundtrackStyle">Стиль музики</label><select id="soundtrackStyle"><option value="">Без генерації / власний файл</option><option value="ambient">Ambient</option><option value="technology">Technology</option><option value="science">Science</option><option value="cinematic">Cinematic</option></select><small id="soundtrackDescription"></small></div><div class="field"><div class="bar"><label for="soundtrackVolume">Гучність генератора</label><output id="soundtrackPercent" for="soundtrackVolume">20%</output></div><input type="range" id="soundtrackVolume" min="0" max="100" step="1" value="20"><small>20% — початковий рівень для фонової музики.</small></div></div><div class="soundtrack-listen"><button type="button" id="soundtrackPlay" class="primary" disabled>Прослухати 12 секунд</button><audio id="soundtrackAudio" controls preload="none" aria-label="Попереднє прослуховування музики" hidden></audio></div><p class="status" id="soundtrackStatus" role="status" aria-live="polite"></p><p class="muted">Повна доріжка генерується лише під час ручного створення MP4 і відповідає тривалості відео. Власний файл у полі «Фонова музика» вище має пріоритет; його попередній режим мікшування не змінено. Синтезований трек не завантажується на GitHub.</p>`;
  const style=document.createElement('style');style.textContent='.soundtrack-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:14px}.soundtrack-grid output{font-variant-numeric:tabular-nums;color:var(--accent);font-weight:700}.soundtrack-grid input[type=range]{accent-color:var(--accent);padding:0}.soundtrack-listen{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:14px}.soundtrack-listen audio{width:min(100%,400px);height:42px}.soundtrack-listen audio[hidden]{display:none}@media(max-width:620px){.soundtrack-grid{grid-template-columns:1fr;gap:12px}}';document.head.append(style);
  projectPanel.after(panel);
  const choice=el('soundtrackStyle'),slider=el('soundtrackVolume'),audio=el('soundtrackAudio'),play=el('soundtrackPlay');
  let catalog=null,loadError=false,objectUrl=null,lastStyle=null,loopCache=null;
  function stopPreview(){audio.pause();audio.removeAttribute('src');audio.load();audio.hidden=true;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;}
  function sync(){
    const s=options(data),id=s?.style||'',volume=s?.volume??DEFAULT_VOLUME;
    if(id!==lastStyle){stopPreview();loopCache=null;lastStyle=id;}
    choice.value=id;slider.value=String(Math.round(volume*100));slider.disabled=!id;
    el('soundtrackPercent').textContent=Math.round(volume*100)+'%';audio.volume=volume;
    el('soundtrackDescription').textContent=id&&catalog?catalog.styles[id].description:'Без нового синтезованого супроводу.';
    play.disabled=!id||!catalog;
    el('soundtrackStatus').textContent=loadError?'Каталог музики недоступний. JSON-налаштування та інші функції збережено.':(data.music?'Використовуватиметься власний файл: '+data.music+(id?' (генератор лише для прослуховування).':'.'):(id?(volume===0?'Гучність 0% — синтезована музика не додається до MP4.':'Генератор обрано; записано в JSON. Рендеринг не запущено.'):'Музичний супровід вимкнено.'));
  }
  choice.onchange=()=>{if(choice.value)data.soundtrack={style:choice.value,volume:data.soundtrack?.volume??DEFAULT_VOLUME};else delete data.soundtrack;display();};
  slider.oninput=()=>{if(data.soundtrack){data.soundtrack.volume=Number(slider.value)/100;display();}};
  play.onclick=()=>{
    try{
      const s=options(data);if(!s||!catalog)return;
      if(!objectUrl){if(!loopCache)loopCache=buildLoop(catalog,s.style);objectUrl=URL.createObjectURL(new Blob([wav(loopCache,12)],{type:'audio/wav'}));audio.src=objectUrl;audio.hidden=false;}
      audio.volume=s.volume;audio.currentTime=0;
      const p=audio.play();if(p)p.catch(()=>{el('soundtrackStatus').textContent='Натисни кнопку відтворення у вбудованому програвачі.';});
    }catch(e){el('soundtrackStatus').textContent=e.message;}
  };
  root.updateMusicPreview=sync;sync();
  fetch(new URL('soundtracks.json',document.baseURI)).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(c=>{if(c.schema!==1||!STYLES.every(x=>c.styles?.[x]))throw Error('Schema');catalog=c;sync();}).catch(()=>{loadError=true;sync();});
  window.addEventListener('pagehide',stopPreview);
})(typeof globalThis!=='undefined'?globalThis:this);

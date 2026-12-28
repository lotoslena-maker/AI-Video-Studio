/* AI Video Studio v1.4: scientific SVG previews, shared local JSON catalog. */
(async function () {
  'use strict';
  const el = id => document.getElementById(id);
  const ns = 'http://www.w3.org/2000/svg';
  if (typeof display !== 'function' || !el('sceneTitle') || !el('diagram')) return;
  const field = document.createElement('div');
  field.className = 'field';
  field.innerHTML = '<label for="scienceMode">Наукова схема для сцени</label><select id="scienceMode" disabled><option>Завантаження каталогу…</option></select><small id="scienceInfo" aria-live="polite"></small>';
  el('image').closest('.field').before(field);
  const mode = el('scienceMode'), info = el('scienceInfo');
  let catalog;
  try {
    const response = await fetch(new URL('diagrams.json', document.baseURI));
    if (!response.ok) throw new Error('HTTP '+response.status);
    catalog = await response.json();
    if (catalog.schema !== 1 || !catalog.diagrams || !catalog.palette) throw new Error('Schema');
  } catch (error) {
    mode.replaceChildren(new Option('Каталог недоступний'));
    info.textContent = 'Не вдалося завантажити схеми. Відкрий вебстудію через GitHub Pages або локальний HTTP-сервер. Попередні функції редактора залишаються доступними.';
    return;
  }
  const palette = catalog.palette;
  const diagrams = catalog.diagrams;
  const allowed = Object.keys(diagrams);
  const legacy = el('diagram'), neutral = el('neutralFrame');
  const svg = document.createElementNS(ns, 'svg');
  svg.id = 'scienceSvg';
  svg.setAttribute('viewBox','0 0 360 640');
  svg.setAttribute('aria-hidden','true');
  svg.style.display='none';
  legacy.after(svg);
  const tools = document.createElement('div');
  tools.className='tools';
  tools.style.margin='0 0 9px';
  tools.innerHTML='<button id="scienceToggle" type="button" disabled>Призупинити анімацію</button><button id="scienceRestart" type="button" disabled>Спочатку</button>';
  svg.closest('.preview').after(tools);
  const toggle = el('scienceToggle'), restart = el('scienceRestart');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !reducedMotion.matches;
  let elapsed=0, previousTime=null, raf=null, currentId=null, currentScene=-1, currentProject='', paths=[], scanner=null;
  mode.replaceChildren(new Option('Автоматично — за темою проєкту','auto'),new Option('Статичний фон v1.3','static'),...allowed.map(id=>new Option(diagrams[id].name,id)));
  mode.disabled=false;
  function svgEl(tag, attrs, value) {
    const node=document.createElementNS(ns,tag);
    for (const [key,v] of Object.entries(attrs)) node.setAttribute(key,String(v));
    if(value!==undefined) node.textContent=value;
    return node;
  }
  function label(x,y,value,size,fill,maxWidth) {
    const t=svgEl('text',{x,y,'font-family':'Arial, sans-serif','font-size':size,'text-anchor':'middle','dominant-baseline':'middle',fill},value);
    svg.append(t);
    if(maxWidth && t.getComputedTextLength()>maxWidth){t.setAttribute('font-size',Math.max(8,size*maxWidth/t.getComputedTextLength()));}
    return t;
  }
  function head(points) {
    const [a,b]=points.slice(-2),theta=Math.atan2(b[1]-a[1],b[0]-a[0]);
    return [b,[b[0]-7*Math.cos(theta-.48),b[1]-7*Math.sin(theta-.48)],[b[0]-7*Math.cos(theta+.48),b[1]-7*Math.sin(theta+.48)]];
  }
  function pointsAttr(points){return points.map(p=>p.join(',')).join(' ');}
  function build(id){
    svg.replaceChildren();paths=[];scanner=null;
    const d=diagrams[id];
    svg.append(svgEl('rect',{x:0,y:0,width:360,height:640,fill:palette.bg}));
    for(const flow of d.flows){
      const track=svgEl('polyline',{points:pointsAttr(flow.points),fill:'none',stroke:palette.line,'stroke-width':1.5,'stroke-linejoin':'round'});
      svg.append(track,svgEl('polygon',{points:pointsAttr(head(flow.points)),fill:palette.line}));
      paths.push({track,phase:flow.phase,length:0});
    }
    for(const s of d.shapes){
      if(s.type==='rect')svg.append(svgEl('rect',{x:s.x,y:s.y,width:s.w,height:s.h,rx:s.r,fill:s.fill,stroke:s.stroke}));
      else if(s.type==='text')label(s.x,s.y,s.text,s.size,s.fill);
    }
    label(180,122,d.detail,10.5,palette.muted,338);
    label(180,502,d.footer,10,palette.muted,338);
    for(const path of paths){
      path.length=path.track.getTotalLength();
      path.dot=svgEl('g',{});
      path.dot.append(svgEl('circle',{cx:0,cy:0,r:4.6,fill:palette.teal,stroke:palette.cyan}),svgEl('circle',{cx:0,cy:0,r:2,fill:palette.gold}));
      svg.append(path.dot);
    }
    if(d.scan){
      const rect=svgEl('rect',{rx:4,fill:'none',stroke:palette.gold,'stroke-width':3});
      const output=svgEl('rect',{rx:3,fill:'#B2872A',stroke:palette.gold,'stroke-width':2});
      svg.append(rect,output);scanner={rect,output};
    }
  }
  function draw(){
    if(!currentId)return;
    const d=diagrams[currentId], phase=((elapsed/d.period+currentScene*.13)%1+1)%1;
    for(const p of paths){
      const point=p.track.getPointAtLength(p.length*((phase+p.phase)%1));
      p.dot.setAttribute('transform',`translate(${point.x} ${point.y})`);
    }
    if(scanner){
      const s=d.scan,n=s.positions,cell=s.cell,k=Math.min(n*n-1,Math.floor(phase*n*n)),row=Math.floor(k/n),col=k%n;
      const attrs=(node,values)=>Object.entries(values).forEach(([key,value])=>node.setAttribute(key,String(value)));
      const side=s.window*cell-2;
      attrs(scanner.rect,{x:s.input[0]+col*cell-2,y:s.input[1]+row*cell-2,width:side+4,height:side+4});
      attrs(scanner.output,{x:s.output[0]+col*cell,y:s.output[1]+row*cell,width:cell-2,height:cell-2});
    }
  }
  function stopLoop(){if(raf!==null)cancelAnimationFrame(raf);raf=null;previousTime=null;}
  function tick(now){
    raf=null;
    if(!currentId||!playing||document.hidden){previousTime=null;return;}
    if(previousTime!==null)elapsed+=Math.min(.12,(now-previousTime)/1000);
    previousTime=now;draw();raf=requestAnimationFrame(tick);
  }
  function startLoop(){if(playing&&currentId&&!document.hidden&&raf===null){previousTime=null;raf=requestAnimationFrame(tick);}}
  function buttons(){toggle.disabled=restart.disabled=!currentId;toggle.textContent=playing?'Призупинити анімацію':'Відтворити анімацію';}
  toggle.onclick=()=>{playing=!playing;buttons();if(playing)startLoop();else stopLoop();};
  restart.onclick=()=>{elapsed=0;previousTime=null;draw();startLoop();};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopLoop();else startLoop();});
  function update(){
    const s=data.scenes[selected], project=el('slug').value.trim();
    const requested=s.diagram??'auto';
    mode.value=requested;
    if(!mode.value){mode.value='auto';info.textContent='Невідома схема в JSON. Обери підтримувану схему перед експортом.';}
    const effective=requested==='auto'?(allowed.includes(project)?project:null):(allowed.includes(requested)?requested:null);
    const storyboard=!s.image&&s.storyboard==='autoencoder_demo'&&Number.isInteger(s.story_step)&&s.story_step>=0&&s.story_step<=5;
    const id=s.image||storyboard?null:effective;
    tools.hidden=storyboard;
    if(s.image){
      info.textContent='Власне зображення має пріоритет над схемою. Для перегляду додай локальний ескіз.';
      legacy.style.display='none';neutral.style.display=el('previewImage').hidden?'grid':'none';neutral.textContent='Зображення';
    }else if(storyboard){
      legacy.style.display='none';neutral.style.display='none';
      info.textContent='Активний приклад із даними. Вибір звичайної схеми замінить розкадрування лише цієї сцени.';
    }else if(id){
      legacy.style.display='none';neutral.style.display='none';info.textContent=diagrams[id].detail+' · рух даних умовний, не симуляція навчання.';
    }else{
      legacy.style.display=project==='autoencoder'?'':'none';neutral.style.display=project==='autoencoder'?'none':'grid';
      info.textContent=requested==='static'?'Статичний режим v1.3.':(requested==='auto'?'Для цієї теми обери наукову схему вручну або додай зображення.':'Невідома схема в JSON. Обери підтримувану схему перед експортом.');
    }
    svg.style.display=id?'':'none';
    svg.closest('.preview').classList.toggle('science-active',!!id||storyboard);
    const changed=id!==currentId||currentScene!==selected||currentProject!==project;
    if(changed){stopLoop();elapsed=0;currentId=id;currentScene=selected;currentProject=project;if(id){build(id);draw();}}
    if(id)startLoop();else stopLoop();buttons();
  }
  mode.onchange=()=>{const s=data.scenes[selected];AVSProject.chooseDiagram(s,mode.value);display();};
  window.updateScientificPreview=update;
  update();
})();

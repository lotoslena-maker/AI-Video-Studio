/* Original AI Video Studio worked-example preview. No model/API/video rendering. */
(async function () {
  'use strict';
  const el=id=>document.getElementById(id);
  if(typeof display!=='function'||!el('diagram'))return;
  const frame=el('diagram').closest('.preview');
  const canvas=document.createElement('canvas');
  canvas.id='storyboardCanvas';canvas.width=720;canvas.height=1280;canvas.hidden=true;
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Приклад автоенкодера на збережених даних');
  Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',zIndex:'2',pointerEvents:'none'});
  frame.append(canvas);
  for(const id of ['previewTitle','previewCaption'])if(el(id))el(id).style.zIndex='3';
  const panel=document.createElement('div');panel.className='note';panel.style.marginTop='12px';
  const intro=document.createElement('p');intro.textContent='Приклад із даними: шість різних етапів автоенкодера — вхід, кодування, латентний код, реконструкція, навчання й помилка.';
  const open=document.createElement('button');open.type='button';open.textContent='Відкрити приклад автоенкодера';open.disabled=true;
  const info=document.createElement('p');info.id='storyboardInfo';info.className='muted';info.setAttribute('aria-live','polite');info.textContent='Завантаження збережених демонстраційних даних…';
  panel.append(intro,open,info);el('library').after(panel);
  const controls=document.createElement('div');controls.className='tools';controls.hidden=true;controls.style.margin='8px 0';
  const label=document.createElement('label');label.textContent='Крок навчання: ';label.htmlFor='storyboardCheckpoint';
  const checkpoint=document.createElement('input');checkpoint.id='storyboardCheckpoint';checkpoint.type='range';checkpoint.min='0';checkpoint.max='6';checkpoint.step='1';checkpoint.value='6';
  const count=document.createElement('span');count.setAttribute('aria-live','polite');
  const staticMode=document.createElement('button');staticMode.type='button';staticMode.textContent='Звичайна схема для цієї сцени';
  controls.append(label,checkpoint,count,staticMode);frame.after(controls);
  let demo=null,worked=null;
  const c=canvas.getContext('2d');if(!c){info.textContent='Canvas недоступний. JSON і Python-перевірка залишаються доступними.';return;}
  const colors={bg:'#0F172A',panel:'#14243B',line:'#294660',ink:'#EDF7FF',muted:'#A5B9CC',cyan:'#5CE6F9',gold:'#F9C250',red:'#F9755F'};
  function text(x,y,s,size=13,color=colors.ink){c.fillStyle=color;c.font=`${size}px Arial, sans-serif`;c.textAlign='center';c.textBaseline='middle';c.fillText(String(s),x,y);}
  function rect(x,y,w,h,fill=colors.panel,outline=colors.line){c.fillStyle=fill;c.fillRect(x,y,w,h);if(outline){c.strokeStyle=outline;c.lineWidth=1;c.strokeRect(x,y,w,h);}}
  function arrow(x1,y1,x2,y2,color=colors.cyan){c.strokeStyle=color;c.fillStyle=color;c.lineWidth=2;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();const a=Math.atan2(y2-y1,x2-x1);c.beginPath();c.moveTo(x2,y2);c.lineTo(x2-7*Math.cos(a-.5),y2-7*Math.sin(a-.5));c.lineTo(x2-7*Math.cos(a+.5),y2-7*Math.sin(a+.5));c.fill();}
  function grid(values,x,y,size,error=false){rect(x-4,y-4,size+8,size+8,'#081524');const n=values.length,m=values[0].length,cell=size/m,tint=error?[249,117,95]:[92,230,249];for(let row=0;row<n;row++)for(let col=0;col<m;col++){const v=Math.max(0,Math.min(1,values[row][col]*(error?3:1)));c.fillStyle=`rgb(${[12,28,44].map((a,i)=>Math.round(a+(tint[i]-a)*v)).join(',')})`;c.fillRect(x+col*cell+.6,y+row*cell+.6,cell-1.2,cell-1.2);}}
  function draw(step){
    c.setTransform(2,0,0,2,0,0);c.fillStyle=colors.bg;c.fillRect(0,0,360,640);rect(12,112,336,404);
    const names=['КОНКРЕТНИЙ ВХІД','КОДУВАННЯ','ЛАТЕНТНИЙ КОД','РЕКОНСТРУКЦІЯ','ЗБЕРЕЖЕНІ КРОКИ НАВЧАННЯ','ПЕРЕВІРКА РЕЗУЛЬТАТУ'];
    text(180,133,names[step],12,colors.cyan);
    if(step===0){grid(demo.input,70,174,220);text(180,425,'16 × 16 = 256 значень',17);text(180,451,'Яскравість пікселя: від 0 до 1',12,colors.muted);text(180,483,'Синтетична цифра 8',12,colors.gold);}
    else if(step===1){text(80,173,'Вхід: 256');text(280,173,'Активації: 64',12);grid(demo.input,25,194,110);const hidden=Array.from({length:8},(_,i)=>demo.encoder_hidden.slice(i*8,i*8+8).map(v=>(v+1)/2));grid(hidden,225,194,110);arrow(146,249,214,249);text(180,335,'Енкодер: 256 → 64 → 8',17,colors.gold);text(180,363,'Кольори справа показують tanh-активації',10,colors.muted);text(180,380,'Їхня шкала: −1 … 1',11,colors.muted);arrow(180,398,180,427);demo.latent.forEach((z,i)=>{const x=34+i*41;rect(x-12,440,24,27,z<0?'#344051':'#445434');text(x,453,`z${i+1}`,10,z<0?colors.cyan:colors.gold);});text(180,489,'Вісім компонентів спільного подання',11,colors.muted);}
    else if(step===2){text(180,173,'Значення коду цього зображення');const zmax=Math.max(...demo.latent.map(Math.abs),1e-9);arrow(24,310,336,310,colors.line);demo.latent.forEach((z,i)=>{const x=34+i*41,y=310-z/zmax*104;rect(x-12,Math.min(y,310),24,Math.abs(y-310)+1,z>=0?colors.gold:colors.cyan,null);text(x,443,`z${i+1}`,10);text(x,464,z.toFixed(2),9,colors.muted);});text(180,492,'Це не вісім окремих підписаних властивостей',10,colors.muted);}
    else if(step===3){text(180,174,'Код 8 → декодер → 256 значень',14,colors.gold);grid(demo.reconstruction,70,203,220);text(180,452,'Відновлене зображення',16);text(180,479,'Реконструкція наближена',12,colors.muted);}
    else if(step===4){const cp=demo.checkpoints[Number(checkpoint.value)];text(180,166,`Крок ${cp.step} із ${demo.checkpoints.at(-1).step}`,15,colors.gold);grid(cp.reconstruction,115,187,130);text(180,341,'MSE на навчальній вибірці',12,colors.muted);text(180,363,cp.loss.toFixed(4),20,colors.cyan);arrow(43,469,323,469,colors.line);arrow(43,469,43,393,colors.line);const ymax=Math.max(...demo.loss_curve.map(p=>p[1]))*1.08;const pts=demo.loss_curve.filter(p=>p[0]<=cp.step);c.beginPath();c.strokeStyle=colors.cyan;pts.forEach(([x,y],i)=>{const xx=43+x/demo.checkpoints.at(-1).step*275,yy=469-y/ymax*70;i?c.lineTo(xx,yy):c.moveTo(xx,yy);});c.stroke();text(180,492,'Показано записані результати, не нове навчання',10,colors.muted);count.textContent=String(cp.step);}
    else{ text(94,174,'Вхід');text(266,174,'Реконструкція',12);grid(demo.input,34,194,120);grid(demo.reconstruction,206,194,120);const error=demo.input.map((row,i)=>row.map((v,j)=>Math.abs(v-demo.reconstruction[i][j])));grid(error,39,359,96,true);text(87,477,'Різниця ×3',10,colors.red);text(234,374,'MSE цього зображення',10,colors.muted);text(234,402,demo.sample_mse.toFixed(4),23,colors.gold);text(234,443,'256 → 8 компонентів',11);text(234,466,'Не гарантія стискання',10,colors.muted);text(234,482,'файлу у 32 рази',10,colors.muted);}
  }
  window.updateStoryboardPreview=function(){
    const s=data.scenes[selected];const active=!!demo&&s.storyboard==='autoencoder_demo'&&Number.isInteger(s.story_step)&&s.story_step>=0&&s.story_step<6&&!s.image;
    canvas.hidden=!active;controls.hidden=!active;canvas.style.display=active?'block':'none';controls.style.display=active?'flex':'none';
    label.hidden=checkpoint.hidden=count.hidden=!active||s.story_step!==4;
    if(active){draw(s.story_step);info.textContent='Збережений синтетичний експеримент. Перегляд у браузері; нове навчання та створення MP4 не запускаються.';}
  };
  checkpoint.oninput=()=>window.updateStoryboardPreview();
  staticMode.onclick=()=>{const s=data.scenes[selected];delete s.storyboard;delete s.story_step;s.diagram='autoencoder';display();};
  try{
    const responses=await Promise.all([fetch(new URL('data/autoencoder-demo.json',document.baseURI)),fetch(new URL('data/autoencoder-worked.json',document.baseURI))]);
    const dataResponse=responses[0];if(!dataResponse.ok)throw Error('Дані недоступні');demo=await dataResponse.json();
    const projectResponse=responses[1];
    if(!projectResponse.ok)throw Error('Сценарій недоступний');worked=normalize(await projectResponse.json());
    const finite=x=>typeof x==='number'&&Number.isFinite(x);const matrix=x=>Array.isArray(x)&&x.length===16&&x.every(row=>Array.isArray(row)&&row.length===16&&row.every(v=>finite(v)&&v>=0&&v<=1));
    if(!matrix(demo.input)||!matrix(demo.reconstruction)||!Array.isArray(demo.latent)||demo.latent.length!==8||!demo.latent.every(finite)||!Array.isArray(demo.encoder_hidden)||demo.encoder_hidden.length!==64||!demo.encoder_hidden.every(v=>finite(v)&&v>=-1&&v<=1)||!Array.isArray(demo.checkpoints)||demo.checkpoints.length<2||!demo.checkpoints.every(cp=>matrix(cp.reconstruction)&&finite(cp.step)&&finite(cp.loss))||!Array.isArray(demo.loss_curve)||!demo.loss_curve.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite)))throw Error('Неправильні демонстраційні дані');
    const mse=demo.input.flat().reduce((sum,v,i)=>sum+(v-demo.reconstruction.flat()[i])**2,0)/256;
    if(!finite(demo.sample_mse)||Math.abs(mse-demo.sample_mse)>1e-6)throw Error('Не збігається MSE');
    checkpoint.max=String(demo.checkpoints.length-1);checkpoint.value=checkpoint.max;open.disabled=false;info.textContent='Дані завантажено. Можна відкрити приклад і порівняти шість сцен.';
    open.onclick=()=>{if(confirm('Відкрити приклад автоенкодера замість поточного сценарію?')){reset(normalize(worked),'autoencoder_worked');say('Відкрито приклад із шістьма різними сценами.');}};
    window.updateStoryboardPreview();
  }catch(error){demo=null;canvas.hidden=true;controls.hidden=true;canvas.style.display=controls.style.display='none';info.textContent='Приклад із даними недоступний. Відкрий вебстудію через HTTP-сервер; інші функції редактора залишаються доступними.';}
})();

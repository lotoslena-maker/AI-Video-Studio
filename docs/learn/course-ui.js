/* Original offline learner interface. No remote calls, code evaluation or media rendering. */
(function(){
  'use strict';
  const el=id=>document.getElementById(id),core=globalThis.AVSCourseCore;
  function node(tag,text,className){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(className)x.className=className;return x;}
  function fatal(error){el('fatalError').hidden=false;el('fatalError').textContent='Урок не вдалося відкрити: '+error.message+' Віднови повний пакет файлів або скористайся текстовим lesson.md.';el('courseWorkspace').hidden=true;}
  try{
    if(!core||!globalThis.AVSCourseData)throw Error('Немає вбудованих даних.');
    const {lesson,demo}=globalThis.AVSCourseData;core.validateLesson(lesson);core.validateDemo(demo);
    const sectionNames={predict:'Передбач',explore:'Досліди',practice:'Порахуй',check:'Перевір себе',reflect:'Поясни'};
    const invalidFields=new Set();let currentStage=0,checkpoint=demo.checkpoints.length-1;
    let writing=false;
    function showMessage(text,kind='info'){const box=el('globalMessage');box.textContent=text;box.dataset.kind=kind;box.hidden=!text;}
    function storageStatus(status){const x=el('saveStatus');if(invalidFields.size){x.textContent='Є некоректне незбережене введення. Виправ його перед експортом або виходом.';x.dataset.kind='warning';}else{x.textContent=status.message;x.dataset.kind=status.kind;}}
    const session=core.session(lesson,{getStorage:()=>window.localStorage,onStatus:storageStatus});session.load();
    const restored=session.get();if(restored.explored.length)currentStage=restored.explored.at(-1);
    function change(action,field){
      try{
        const result=session.dispatch(action);if(field){invalidFields.delete(field);el(field).removeAttribute('aria-invalid');}
        storageStatus(session.status());showMessage('');render();return result;
      }catch(error){
        if(field){invalidFields.add(field);el(field).setAttribute('aria-invalid','true');}
        storageStatus(session.status());showMessage(error.message,'error');render();return null;
      }
    }
    function ready(){if(invalidFields.size){showMessage('Спочатку виправ некоректне введення. Експорт не повинен приховувати незбережений текст.','error');return false;}return true;}
    function visibleResults(){
      const current=session.get();
      if(invalidFields.has('practiceAnswer'))current.practice.checked=false;
      if(invalidFields.has('prediction'))current.prediction='';
      if(invalidFields.has('reflection'))current.reflection='';
      return core.results(current,lesson);
    }
    function download(name,text,type){
      const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function go(section,focus=true){
      if(!core.SECTIONS.includes(section))return;
      change({type:'section',value:section});
      if(section==='explore')change({type:'visit',index:currentStage});
      if(focus)el('heading-'+section).focus();
    }
    function fillText(id,value){el(id).textContent=value;}
    fillText('heroTitle',lesson.title);fillText('heroSubtitle',lesson.subtitle);fillText('lessonMinutes','≈ '+lesson.minutes+' хвилин');document.title=lesson.title+' · AI Video Studio';
    el('outcomes').replaceChildren(...lesson.outcomes.map(text=>node('li',text)));
    for(const [id,text] of Object.entries({predictionPrompt:lesson.predict.prompt,predictionHint:lesson.predict.hint,exploreIntro:lesson.explore.intro,practicePrompt:lesson.practice.prompt,practiceHint:lesson.practice.hint,practiceCode:lesson.practice.python,reflectionPrompt:lesson.reflection.prompt}))fillText(id,text);
    el('reflectionRubric').replaceChildren(...lesson.reflection.rubric.map(text=>node('li',text)));
    for(const section of core.SECTIONS)el('nav-'+section).onclick=()=>go(section);
    const stageButtons=lesson.explore.stages.map((stage,i)=>{
      const b=node('button',String(i+1).padStart(2,'0')+' · '+stage.title);b.type='button';b.onclick=()=>{currentStage=i;change({type:'visit',index:i});};return b;
    });el('stageTabs').replaceChildren(...stageButtons);
    const number=(x,places=6)=>x.toLocaleString('uk-UA',{maximumFractionDigits:places,minimumFractionDigits:0});
    const practiceRows=lesson.practice.input.map((v,i)=>{const row=node('tr');row.append(node('th',String(i+1)),node('td',number(v)),node('td',number(lesson.practice.reconstruction[i])));row.children[0].setAttribute('scope','row');return row;});el('practiceRows').replaceChildren(...practiceRows);
    const quizNodes=new Map();
    for(const [index,q] of lesson.questions.entries()){
      const field=node('fieldset',undefined,'question');field.append(node('legend',(index+1)+'. '+q.prompt));const choices=[];
      for(const c of q.choices){const label=node('label',undefined,'choice'),input=node('input');input.type='radio';input.name='quiz-'+q.id;input.value=c.id;input.id='quiz-'+q.id+'-'+c.id;label.htmlFor=input.id;input.onchange=()=>change({type:'quiz_answer',id:q.id,value:c.id});label.append(input,node('span',c.text));field.append(label);choices.push({input,label,choice:c});}
      const feedback=node('div',undefined,'feedback');feedback.hidden=true;feedback.setAttribute('aria-live','polite');field.append(feedback);quizNodes.set(q.id,{field,choices,feedback});el('questionList').append(field);
    }
    el('prediction').oninput=()=>change({type:'prediction',value:el('prediction').value},'prediction');
    el('reflection').oninput=()=>change({type:'reflection',value:el('reflection').value},'reflection');
    el('practiceAnswer').oninput=()=>change({type:'practice_answer',value:el('practiceAnswer').value},'practiceAnswer');
    el('checkPractice').onclick=()=>{if(ready())change({type:'practice_check'});};
    el('checkQuiz').onclick=()=>{if(ready())change({type:'quiz_check'});};
    el('checkpointSlider').max=String(demo.checkpoints.length-1);el('checkpointSlider').value=String(checkpoint);
    el('checkpointSlider').oninput=()=>{const value=Number(el('checkpointSlider').value);if(Number.isInteger(value)&&value>=0&&value<demo.checkpoints.length){checkpoint=value;renderStage(session.get());}};
    el('previousSection').onclick=()=>{const s=session.get();go(core.SECTIONS[core.SECTIONS.indexOf(s.current_section)-1]);};
    el('nextSection').onclick=()=>{const s=session.get();go(core.SECTIONS[core.SECTIONS.indexOf(s.current_section)+1]);};
    el('exportJSON').onclick=()=>{if(ready()){download('autoencoder_progress.json',JSON.stringify(session.get(),null,2),'application/json');showMessage('JSON-копію підготовлено. Перевір завантаження браузера.');}};
    el('exportMD').onclick=()=>{if(ready()){download('autoencoder_learning_notes.md',core.markdown(session.get(),lesson),'text/markdown;charset=utf-8');showMessage('Підсумок підготовлено. Перевір завантаження браузера.');}};
    el('importProgress').onclick=()=>el('progressFile').click();
    el('progressFile').onchange=async()=>{
      const file=el('progressFile').files?.[0];el('progressFile').value='';if(!file)return;
      try{
        if(typeof file.size!=='number'||file.size>core.MAX_BYTES)throw Error('Файл прогресу перевищує 256 KiB.');
        const candidate=core.parse(await file.text(),lesson);
        if(!confirm('Замінити поточні відповіді та прогрес цим JSON-файлом? За потреби спочатку завантаж власну копію.'))return;
        invalidFields.clear();for(const id of ['prediction','reflection','practiceAnswer'])el(id).removeAttribute('aria-invalid');
        session.replace(candidate);currentStage=candidate.explored.at(-1)??0;checkpoint=demo.checkpoints.length-1;el('checkpointSlider').value=String(checkpoint);render();showMessage('Прогрес відкрито. Правильність відповідей обчислено заново за поточним уроком.');
      }catch(error){showMessage('Імпорт не змінено: '+error.message,'error');}
    };
    el('resetProgress').onclick=()=>{
      if(!confirm('Очистити локальний прогрес тільки цього уроку й почати заново? Експортовані файли залишаться у тебе.'))return;
      invalidFields.clear();for(const id of ['prediction','reflection','practiceAnswer'])el(id).removeAttribute('aria-invalid');session.reset();currentStage=0;checkpoint=demo.checkpoints.length-1;el('checkpointSlider').value=String(checkpoint);render();showMessage('Відкрито новий початок уроку.');
    };
    window.addEventListener('beforeunload',event=>{if(invalidFields.size||session.hasUnsaved()){event.preventDefault();event.returnValue='';}});
    for(const source of lesson.sources||[]){
      const item=node('li');
      if(source.url==='../data/autoencoder-demo.json'){
        const button=node('button',source.label+' — завантажити JSON');button.type='button';button.onclick=()=>{download('autoencoder_recorded_demo.json',JSON.stringify(demo,null,2),'application/json');showMessage('Збережені дані підготовлено для завантаження.');};item.append(button);
      }else if(typeof source.url==='string'&&/^https:\/\//i.test(source.url)){
        const a=node('a',source.label);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';item.append(a);
      }else item.textContent=source.label||'Матеріал проєкту';
      el('sourcesList').append(item);
    }
    const canvas=el('experimentCanvas'),ctx=canvas.getContext('2d');
    const colors={background:'#101f32',surface:'#182d43',line:'#34526a',ink:'#e9f4fc',muted:'#a9c2d5',cyan:'#74dce6',gold:'#ffd079',error:'#f0a184'};
    function text(x,y,value,size=16,color=colors.ink,align='center'){ctx.fillStyle=color;ctx.font=(size>=24?'600 ':'')+size+'px Segoe UI, Arial, sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(String(value),x,y);}
    function rect(x,y,w,h,fill,outline){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);if(outline){ctx.strokeStyle=outline;ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);}}
    function arrow(x1,y1,x2,y2,color=colors.cyan){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();const a=Math.atan2(y2-y1,x2-x1);ctx.beginPath();ctx.moveTo(x2,y2);ctx.lineTo(x2-9*Math.cos(a-.5),y2-9*Math.sin(a-.5));ctx.lineTo(x2-9*Math.cos(a+.5),y2-9*Math.sin(a+.5));ctx.fill();}
    function grid(values,x,y,size,error=false){
      rect(x-5,y-5,size+10,size+10,'#0b1727',colors.line);const rows=values.length,cols=values[0].length,w=size/cols,h=size/rows,tint=error?[240,161,132]:[116,220,230];
      for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const v=Math.max(0,Math.min(1,values[i][j]*(error?3:1)));rect(x+j*w+.5,y+i*h+.5,w-1,h-1,'rgb('+[17,37,56].map((n,k)=>Math.round(n+(tint[k]-n)*v)).join(',')+')');}
    }
    function drawCanvas(stage){
      if(!ctx)return;
      ctx.setTransform(1,0,0,1,0,0);rect(0,0,720,440,colors.background);
      if(stage===0){grid(demo.input,52,75,264);text(489,125,'16 × 16',38,colors.cyan);text(489,180,'256 значень яскравості',18);text(489,240,'Вхідні пікселі: 0 … 1',16,colors.muted);text(489,285,'Синтетична цифра 8',16,colors.gold);text(184,377,'Один зафіксований приклад',14,colors.muted);}
      else if(stage===1){text(142,57,'Вхід',17);text(570,57,'Приховані активації',17);grid(demo.input,52,87,180);const hidden=Array.from({length:8},(_,i)=>demo.encoder_hidden.slice(i*8,i*8+8).map(v=>(v+1)/2));grid(hidden,480,87,180);arrow(260,177,452,177);text(360,142,'Енкодер',18,colors.gold);text(360,217,'256 → 64 → 8',22,colors.cyan);text(142,301,'Яскравість: 0 … 1',14,colors.muted);text(570,301,'tanh: −1 … 1',14,colors.muted);text(360,369,'Вісім координат разом утворюють компактний код',17);}
      else if(stage===2){text(360,40,'Координати латентного коду цього зображення',18);const limit=Math.max(...demo.latent.map(Math.abs));arrow(35,139,687,139,colors.line);text(25,139,'0',12,colors.muted);demo.latent.forEach((v,i)=>{const x=74+i*82,y=139-v/limit*157;rect(x-21,Math.min(139,y),42,Math.max(1,Math.abs(y-139)),v>=0?colors.gold:colors.cyan);text(x,337,'z'+(i+1),15);text(x,368,number(v,2),14,colors.muted);});text(360,413,'Знак координати не є позначкою помилки',15,colors.muted);}
      else if(stage===3){text(194,130,'8 координат',28,colors.gold);text(194,182,'Компактне представлення',15,colors.muted);arrow(75,234,312,234);text(194,274,'Декодер',20,colors.cyan);grid(demo.reconstruction,392,75,264);text(524,380,'256 відновлених значень',17);}
      else if(stage===4){const cp=demo.checkpoints[checkpoint];text(174,42,'Крок '+cp.step+' із '+demo.checkpoints.at(-1).step,22,colors.gold);grid(cp.reconstruction,69,86,210);text(174,331,'MSE цього зразка',14,colors.muted);text(174,365,number(cp.sample_mse),27,colors.cyan);text(505,68,'MSE навчальної вибірки',17);const left=364,right=672,top=114,bottom=312,max=Math.max(...demo.loss_curve.map(p=>p[1]))*1.1,end=demo.checkpoints.at(-1).step;arrow(left,bottom,right+8,bottom,colors.line);arrow(left,bottom,left,top-8,colors.line);ctx.strokeStyle=colors.cyan;ctx.lineWidth=3;ctx.beginPath();const points=demo.loss_curve.filter(p=>p[0]<=cp.step);points.forEach(([step,loss],i)=>{const x=left+step/end*(right-left),y=bottom-loss/max*(bottom-top);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();const px=left+cp.step/end*(right-left),py=bottom-cp.loss/max*(bottom-top);ctx.beginPath();ctx.fillStyle=colors.gold;ctx.arc(px,py,5,0,Math.PI*2);ctx.fill();text(left,335,'0',12,colors.muted);text(right,335,String(end),12,colors.muted);text(510,365,number(cp.loss),25,colors.gold);text(360,414,'Збережені результати · повзунок не запускає навчання',14,colors.muted);}
      else{const error=demo.input.map((row,i)=>row.map((v,j)=>Math.abs(v-demo.reconstruction[i][j])));text(127,58,'Вхід',17);text(360,58,'Реконструкція',17);text(593,58,'Різниця ×3',17,colors.error);grid(demo.input,43,92,168);grid(demo.reconstruction,276,92,168);grid(error,509,92,168,true);text(360,314,'MSE показаного зразка',17,colors.muted);text(360,356,number(demo.sample_mse),34,colors.gold);text(360,411,'256 → 8 компонентів не гарантує стискання файла у 32 рази',14,colors.muted);}
    }
    function renderStage(progress){
      const stage=lesson.explore.stages[currentStage];fillText('stageTitle',stage.title);fillText('stageBody',stage.body);fillText('stageTakeaway',stage.takeaway);fillText('stageEyebrow','Етап '+(currentStage+1)+' / 6');canvas.setAttribute('aria-label',stage.title+'. '+stage.takeaway);
      stageButtons.forEach((button,i)=>{button.setAttribute('aria-pressed',String(i===currentStage));button.dataset.visited=String(progress.explored.includes(i));});
      el('checkpointControls').hidden=currentStage!==4;fillText('checkpointValue',String(demo.checkpoints[checkpoint].step));el('checkpointSlider').setAttribute('aria-valuetext','Записаний крок '+demo.checkpoints[checkpoint].step);
      let rows;
      if(currentStage===0)rows=[['Розмір зображення','16 × 16'],['Кількість пікселів','256'],['Діапазон яскравості','0 … 1'],['Тип даних','Синтетична цифра 8']];
      else if(currentStage===1)rows=[['Енкодер','256 → 64 → 8'],['Проміжний шар','64 значення'],['Активація проміжного шару','tanh; значення −1 … 1'],['Латентний шар','8 координат, лінійна активація']];
      else if(currentStage===2)rows=demo.latent.map((v,i)=>['z'+(i+1),number(v)]);
      else if(currentStage===3)rows=[['Декодер','8 → 64 → 256'],['Розмір реконструкції','16 × 16'],['MSE показаного зразка',number(demo.sample_mse)],['Тип результату','Наближена реконструкція']];
      else if(currentStage===4){const cp=demo.checkpoints[checkpoint];rows=[['Записаний крок',String(cp.step)],['MSE показаного зразка',number(cp.sample_mse)],['MSE навчальної вибірки',number(cp.loss)],['Що виконується зараз','Читання збережених даних']];}
      else rows=[['MSE показаного зразка',number(demo.sample_mse)],['Середня train MSE наприкінці',number(demo.train_mse_final)],['Середня validation MSE наприкінці',number(demo.validation_mse_final)],['Карта різниць','Абсолютна різниця ×3 для видимості; колір обмежено діапазоном 0 … 1']];
      el('dataRows').replaceChildren(...rows.map(([label,value])=>{const row=node('tr');const th=node('th',label);th.setAttribute('scope','row');row.append(th,node('td',value));return row;}));fillText('stageVisitStatus','Відвідано '+progress.explored.length+' із 6 етапів. Переглянь кожен етап, щоб завершити цю активність.');
      drawCanvas(currentStage);
    }
    function render(){
      if(writing)return;writing=true;
      try{
        const progress=session.get(),r=visibleResults(),index=core.SECTIONS.indexOf(progress.current_section);
        for(const section of core.SECTIONS){const nav=el('nav-'+section);nav.setAttribute('aria-label',sectionNames[section]+(r.done[section]?' — активність виконано':''));if(section===progress.current_section)nav.setAttribute('aria-current','step');else nav.removeAttribute('aria-current');const done=nav.querySelector('.step-done');if(done)done.textContent=r.done[section]?'✓':'';el('panel-'+section).hidden=section!==progress.current_section;}
        fillText('progressText',r.completed+' із 5 активностей');el('progressFill').style.width=(r.completed/5*100)+'%';el('progressBar').setAttribute('aria-valuenow',String(r.completed));fillText('sectionPosition','Крок '+(index+1)+' із 5');el('previousSection').disabled=index===0;el('nextSection').disabled=index===4;
        for(const [id,value] of [['prediction',progress.prediction],['reflection',progress.reflection],['practiceAnswer',progress.practice.answer]])if(!invalidFields.has(id)&&el(id).value!==value)el(id).value=value;
        fillText('predictionCounter',Array.from(el('prediction').value).length+' / 2000');fillText('reflectionCounter',Array.from(el('reflection').value).length+' / 2000');fillText('previousPrediction',progress.prediction.trim()||'Початковий прогноз ще не записано. Можна повернутися до першого кроку.');
        const pf=el('practiceFeedback');pf.hidden=!r.practice;
        if(r.practice){pf.dataset.kind=r.practice.correct?'correct':'retry';pf.replaceChildren(node('strong',r.practice.correct?'Число правильне в межах допуску.':'Спробуй перевірити обчислення.'),node('p',r.practice.correct?lesson.practice.feedback_correct:lesson.practice.feedback_incorrect),node('p','Для цих чотирьох пікселів MSE = '+number(lesson.practice.expected_mse)+'. Допуск: '+number(lesson.practice.tolerance)+'.'));}
        for(const q of lesson.questions){const group=quizNodes.get(q.id),chosen=progress.quiz.answers[q.id];for(const c of group.choices){c.input.checked=c.choice.id===chosen;delete c.label.dataset.result;if(r.quiz&&c.choice.id===chosen)c.label.dataset.result=chosen===q.correct_choice?'correct':'incorrect';}group.feedback.hidden=!r.quiz;if(r.quiz){const c=q.choices.find(v=>v.id===chosen);group.feedback.dataset.kind=chosen===q.correct_choice?'correct':'retry';group.feedback.replaceChildren(node('strong',chosen===q.correct_choice?'Правильно.':'Потрібно уточнити.'),node('p',c.feedback));}}
        const qs=el('quizSummary');qs.hidden=!r.quiz;if(r.quiz){qs.dataset.kind=r.quiz.correct===r.quiz.total?'correct':'retry';qs.textContent='Правильних відповідей: '+r.quiz.correct+' із '+r.quiz.total+'. '+(r.quiz.correct===r.quiz.total?'Поясни собі, чому інші варіанти не підходять.':'Прочитай розбір і за бажанням перевір відповіді ще раз.');}
        const summary=el('lessonSummary');summary.replaceChildren(node('h3',r.completed===5?'Усі п’ять активностей опрацьовано':'Твій поточний підсумок'),node('p','Виконано активностей: '+r.completed+'/5.'),node('p',r.practice?'Числова вправа: '+(r.practice.correct?'правильно в межах допуску.':'є відповідь, яка потребує виправлення.'):'Числова вправа ще не перевірена.'),node('p',r.quiz?'Самоперевірка: '+r.quiz.correct+'/3 правильних відповідей.':'Самоперевірка ще не завершена.'),node('p','Тексти прогнозу та пояснення не оцінюються автоматично. Наявність відповіді означає виконану активність, а не підтверджену правильність.'));
        renderStage(progress);storageStatus(session.status());
      }finally{writing=false;}
    }
    render();
    // Small public surface for integration checks; never uploads or sends data.
    globalThis.AVSCourseApp={getProgress:()=>session.get(),getResults:visibleResults,navigate:section=>go(section,false)};
  }catch(error){fatal(error);}
})();

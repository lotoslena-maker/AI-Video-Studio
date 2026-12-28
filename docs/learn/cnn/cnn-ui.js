/* Original local learner UI. Uses only embedded source data and browser storage. */
(function(){
  'use strict';
  const el=id=>document.getElementById(id),core=globalThis.AVSCourseCore,math=globalThis.AVSCNNCore;
  function node(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
  const fill=(id,text)=>{el(id).textContent=text;};
  function fatal(error){el('fatalError').hidden=false;fill('fatalError','Не вдалося відкрити урок: '+error.message+' Віднови повний пакет або відкрий текстовий lesson.md.');el('courseWorkspace').hidden=true;}
  try{
    if(!core||!math||!globalThis.AVSCNNData)throw Error('Немає модулів або вбудованих даних.');
    const {lesson,demo}=globalThis.AVSCNNData;core.validateLesson(lesson);math.validateDemo(demo);
    if(lesson.id!=='cnn-foundations')throw Error('Відкрито дані іншого уроку.');
    const invalid=new Set(),names={predict:'Передбач',explore:'Досліди',practice:'Порахуй',check:'Перевір себе',reflect:'Поясни'};
    let stage=0,stride=1,padding=0,index=0,poolIndex=0,writing=false,experiment;
    const number=x=>x.toLocaleString('uk-UA',{maximumFractionDigits:6});
    function message(text,kind='info'){fill('globalMessage',text);el('globalMessage').dataset.kind=kind;el('globalMessage').hidden=!text;}
    function storageStatus(status){fill('saveStatus',invalid.size?'Є некоректне незбережене введення. Виправ його перед експортом або виходом.':status.message);el('saveStatus').dataset.kind=invalid.size?'warning':status.kind;}
    const session=core.session(lesson,{getStorage:()=>window.localStorage,onStatus:storageStatus});session.load();stage=session.get().explored.at(-1)??0;
    function results(){const p=session.get();if(invalid.has('practiceAnswer'))p.practice.checked=false;if(invalid.has('prediction'))p.prediction='';if(invalid.has('reflection'))p.reflection='';return core.results(p,lesson);}
    function change(action,field){
      try{session.dispatch(action);if(field){invalid.delete(field);el(field).removeAttribute('aria-invalid');}message('');render();return true;}
      catch(error){if(field){invalid.add(field);el(field).setAttribute('aria-invalid','true');}message(error.message,'error');render();return false;}
    }
    function ready(){if(!invalid.size)return true;message('Виправ некоректне введення перед перевіркою чи експортом.','error');return false;}
    function download(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    function navigate(section,focus=true){if(!core.SECTIONS.includes(section))return;change({type:'section',value:section});if(section==='explore')change({type:'visit',index:stage});if(focus)el('heading-'+section).focus();}
    document.title=lesson.title+' · AI Video Studio';fill('heroTitle',lesson.title);fill('heroSubtitle',lesson.subtitle);fill('lessonMinutes','≈ '+lesson.minutes+' хвилин');
    el('outcomes').replaceChildren(...lesson.outcomes.map(t=>node('li',t)));
    for(const [id,text] of Object.entries({predictionPrompt:lesson.predict.prompt,predictionHint:lesson.predict.hint,exploreIntro:lesson.explore.intro,practicePrompt:lesson.practice.prompt,practiceHint:lesson.practice.hint,practiceCode:lesson.practice.python,reflectionPrompt:lesson.reflection.prompt}))fill(id,text);
    el('reflectionRubric').replaceChildren(...lesson.reflection.rubric.map(t=>node('li',t)));
    for(const s of core.SECTIONS)el('nav-'+s).onclick=()=>navigate(s);
    const stageButtons=lesson.explore.stages.map((s,i)=>{const b=node('button',String(i+1).padStart(2,'0')+' · '+s.title.replace(/^\d+\.\s*/, ''));b.type='button';b.onclick=()=>{stage=i;change({type:'visit',index:i});};return b;});el('stageTabs').replaceChildren(...stageButtons);
    function drawMatrix(id,data,caption,{selected,inside,padded}={}){
      const table=node('table',undefined,'matrix-table'),head=node('thead'),tr=node('tr');table.append(node('caption',caption));
      const corner=node('th','');corner.setAttribute('scope','col');tr.append(corner);
      data[0].forEach((_,j)=>{const th=node('th',String(j));th.setAttribute('scope','col');tr.append(th);});head.append(tr);table.append(head);
      const body=node('tbody');data.forEach((row,i)=>{const line=node('tr'),th=node('th',String(i));th.setAttribute('scope','row');line.append(th);row.forEach((v,j)=>{const c=node('td',number(v));const classes=[];if(v>0)classes.push('positive');if(v<0)classes.push('negative');if(selected&&selected(i,j)){classes.push('selected');c.setAttribute('aria-current','true');}if(inside&&inside(i,j))classes.push('in-window');if(padded&&padded(i,j))classes.push('padding-cell');c.className=classes.join(' ');line.append(c);});body.append(line);});table.append(body);el(id).replaceChildren(table);
    }
    drawMatrix('practicePatch',lesson.practice.patch,'Зафіксоване вікно 3 × 3');drawMatrix('practiceKernel',lesson.practice.kernel,'Заданий фільтр 3 × 3');
    const quiz=new Map();
    for(const [i,q] of lesson.questions.entries()){
      const field=node('fieldset',undefined,'question');field.append(node('legend',(i+1)+'. '+q.prompt));const choices=[];
      for(const c of q.choices){const label=node('label',undefined,'choice'),input=node('input');input.type='radio';input.name='quiz-'+q.id;input.value=c.id;input.id='quiz-'+q.id+'-'+c.id;label.htmlFor=input.id;input.onchange=()=>change({type:'quiz_answer',id:q.id,value:c.id});label.append(input,node('span',c.text));field.append(label);choices.push({input,label,choice:c});}
      const feedback=node('div',undefined,'feedback');feedback.hidden=true;feedback.setAttribute('aria-live','polite');field.append(feedback);el('questionList').append(field);quiz.set(q.id,{choices,feedback});
    }
    for(const [id,type] of [['prediction','prediction'],['reflection','reflection'],['practiceAnswer','practice_answer']])el(id).oninput=()=>change({type,value:el(id).value},id);
    el('checkPractice').onclick=()=>{if(ready())change({type:'practice_check'});};el('checkQuiz').onclick=()=>{if(ready())change({type:'quiz_check'});};
    el('previousSection').onclick=()=>navigate(core.SECTIONS[core.SECTIONS.indexOf(session.get().current_section)-1]);el('nextSection').onclick=()=>navigate(core.SECTIONS[core.SECTIONS.indexOf(session.get().current_section)+1]);
    function resetExperiment(){stride=1;padding=0;index=0;poolIndex=0;el('strideSelect').value='1';el('paddingSelect').value='0';}
    function controlsChanged(){const s=Number(el('strideSelect').value),p=Number(el('paddingSelect').value);if(![1,2].includes(s)||![0,1].includes(p)){el('strideSelect').value=String(stride);el('paddingSelect').value=String(padding);message('Для цього досліду доступні кроки 1 або 2 й відступ 0 або 1.','error');return;}stride=s;padding=p;index=0;poolIndex=0;renderExperiment();}
    el('strideSelect').onchange=controlsChanged;el('paddingSelect').onchange=controlsChanged;
    el('windowSelect').onchange=()=>{const value=Number(el('windowSelect').value);if(Number.isInteger(value)&&value>=0&&value<experiment.convolution.windows.length){index=value;renderExperiment();}};
    el('previousWindow').onclick=()=>{if(index>0){index--;renderExperiment();}};el('nextWindow').onclick=()=>{if(index<experiment.convolution.windows.length-1){index++;renderExperiment();}};
    el('poolWindowSelect').onchange=()=>{const value=Number(el('poolWindowSelect').value);if(Number.isInteger(value)&&value>=0&&value<experiment.pool.windows.length){poolIndex=value;renderExperiment();}};
    el('exportJSON').onclick=()=>{if(ready()){download('cnn_progress.json',JSON.stringify(session.get(),null,2),'application/json');message('JSON підготовлено. Перевір завантаження браузера.');}};
    el('exportMD').onclick=()=>{if(ready()){download('cnn_learning_notes.md',core.markdown(session.get(),lesson),'text/markdown;charset=utf-8');message('Нотатки підготовлено. Перевір завантаження браузера.');}};
    el('exportDemo').onclick=()=>download('cnn_demo_data.json',JSON.stringify(demo,null,2),'application/json');
    el('importProgress').onclick=()=>el('progressFile').click();
    el('progressFile').onchange=async()=>{
      const file=el('progressFile').files?.[0];el('progressFile').value='';if(!file)return;
      try{
        if(typeof file.size!=='number'||!Number.isFinite(file.size)||file.size<0||file.size>core.MAX_BYTES)throw Error('Файл прогресу має бути не більшим за 256 KiB.');
        const candidate=core.parse(await file.text(),lesson);
        if(!confirm('Замінити поточні відповіді та прогрес цього уроку JSON-файлом? За потреби спочатку збережи власну копію.'))return;
        invalid.clear();for(const id of ['prediction','reflection','practiceAnswer'])el(id).removeAttribute('aria-invalid');session.replace(candidate);stage=candidate.explored.at(-1)??0;resetExperiment();render();message('Прогрес відкрито. Правильність обчислено з відповідей; дослід повернуто до базових умов.');
      }catch(error){message('Імпорт не змінено: '+error.message,'error');}
    };
    el('resetProgress').onclick=()=>{if(!confirm('Очистити локальний прогрес лише цього уроку? Експортовані файли залишаться у тебе.'))return;invalid.clear();for(const id of ['prediction','reflection','practiceAnswer'])el(id).removeAttribute('aria-invalid');session.reset();stage=0;resetExperiment();render();message('Урок відкрито з початку.');};
    window.addEventListener('beforeunload',event=>{if(invalid.size||session.hasUnsaved()){event.preventDefault();event.returnValue='';}});
    for(const source of lesson.sources||[]){const li=node('li');if(typeof source.url==='string'&&/^https:\/\//i.test(source.url)){const a=node('a',source.label);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';li.append(a);}else li.textContent=(source.label||'Дані уроку')+' — кнопка завантаження нижче.';el('sourcesList').append(li);}
    function renderExperiment(){
      const conv=math.convolve(demo.input,demo.kernel,{stride,padding,bias:demo.bias}),activation=math.relu(conv.output),pooled=math.pool(activation,{size:2,stride:1});
      index=Math.min(index,conv.windows.length-1);poolIndex=Math.min(poolIndex,pooled.windows.length-1);experiment={stride,padding,index,convolution:conv,relu:activation,pool:pooled};
      const win=conv.windows[index],pwin=pooled.windows[poolIndex];
      const options=conv.windows.map((w,i)=>{const op=node('option','Рядок '+w.row+', стовпець '+w.col+' → '+number(w.sum));op.value=String(i);return op;});el('windowSelect').replaceChildren(...options);el('windowSelect').value=String(index);
      el('previousWindow').disabled=index===0;el('nextWindow').disabled=index===conv.windows.length-1;
      const poptions=pooled.windows.map((w,i)=>{const op=node('option','Рядок '+w.row+', стовпець '+w.col+' → '+number(w.value));op.value=String(i);return op;});el('poolWindowSelect').replaceChildren(...poptions);el('poolWindowSelect').value=String(poolIndex);
      const n=5+2*padding,padded=Array.from({length:n},(_,r)=>Array.from({length:n},(_,c)=>demo.input[r-padding]?.[c-padding]??0));
      drawMatrix('inputMatrix',padded,padding?'Вхід із нульовим відступом: 7 × 7':'Вхід: 5 × 5',{inside:(r,c)=>r>=win.row*stride&&r<win.row*stride+3&&c>=win.col*stride&&c<win.col*stride+3,padded:(r,c)=>padding&&(r===0||c===0||r===n-1||c===n-1)});
      drawMatrix('kernelMatrix',demo.kernel,'Фільтр: 3 × 3, без перевертання');
      drawMatrix('patchMatrix',win.patch,'Обране вікно');drawMatrix('windowKernelMatrix',demo.kernel,'Попарно множимо на фільтр');drawMatrix('productMatrix',win.products,'Дев’ять добутків');
      drawMatrix('convolutionMatrix',conv.output,'Карта до ReLU',{selected:(r,c)=>r===win.row&&c===win.col});drawMatrix('reluMatrix',activation,'Після ReLU: max(0, x)',{selected:(r,c)=>r===win.row&&c===win.col});
      drawMatrix('poolInputMatrix',activation,'Вхід пулінгу: після ReLU',{inside:(r,c)=>r>=pwin.row&&r<pwin.row+2&&c>=pwin.col&&c<pwin.col+2});drawMatrix('poolPatchMatrix',pwin.patch,'Обране вікно 2 × 2');drawMatrix('poolOutputMatrix',pooled.output,'Max pooling, крок 1',{selected:(r,c)=>r===pwin.row&&c===pwin.col});
      fill('shapeFormula','Розмір карти: floor((5 + 2 × '+padding+' − 3) / '+stride+') + 1 = '+conv.shape[0]+'; вихід '+conv.shape[0]+' × '+conv.shape[1]+'.');
      fill('windowPosition','Вікно '+(index+1)+' із '+conv.windows.length+'. Вихід: рядок '+win.row+', стовпець '+win.col+'. Контур у таблиці входу позначає поточне вікно.');
      fill('windowEquation',win.products.flat().map(v=>v<0?'('+number(v)+')':number(v)).join(' + ')+' + 0 = '+number(win.sum)+'. Після ReLU: '+number(Math.max(0,win.sum))+'.');
      fill('poolEquation','max('+pwin.patch.flat().map(number).join('; ')+') = '+number(pwin.value)+'.');
      fill('poolShape','Пулінг: вікно 2 × 2, крок 1, без відступу. Розмір '+pooled.shape[0]+' × '+pooled.shape[1]+'. Беремо лише повні вікна; пулінг не додає нулів.');
      el('inputView').hidden=stage===5;el('windowView').hidden=stage<2||stage>3;el('mapView').hidden=stage<3||stage>4;el('reluMatrix').hidden=stage!==4;el('poolView').hidden=stage!==5;
    }
    function render(){
      if(writing)return;writing=true;
      try{
        const p=session.get(),r=results(),position=core.SECTIONS.indexOf(p.current_section);
        for(const section of core.SECTIONS){const nav=el('nav-'+section);nav.setAttribute('aria-label',names[section]+(r.done[section]?' — активність виконано':''));if(section===p.current_section)nav.setAttribute('aria-current','step');else nav.removeAttribute('aria-current');const done=nav.querySelector('.step-done');if(done)done.textContent=r.done[section]?'✓':'';el('panel-'+section).hidden=section!==p.current_section;}
        fill('progressText',r.completed+' із 5 активностей');el('progressFill').style.width=r.completed/5*100+'%';el('progressBar').setAttribute('aria-valuenow',String(r.completed));fill('sectionPosition','Крок '+(position+1)+' із 5');el('previousSection').disabled=position===0;el('nextSection').disabled=position===4;
        for(const [id,value] of [['prediction',p.prediction],['reflection',p.reflection],['practiceAnswer',p.practice.answer]])if(!invalid.has(id)&&el(id).value!==value)el(id).value=value;
        fill('predictionCounter',Array.from(el('prediction').value).length+' / 2000');fill('reflectionCounter',Array.from(el('reflection').value).length+' / 2000');fill('previousPrediction',p.prediction.trim()||'Початковий прогноз ще не записано.');
        const pf=el('practiceFeedback');pf.hidden=!r.practice;if(r.practice){pf.dataset.kind=r.practice.correct?'correct':'retry';pf.replaceChildren(node('strong',r.practice.correct?'Правильно в межах допуску.':'Перевір суму й знак.'),node('p',r.practice.correct?lesson.practice.feedback_correct:lesson.practice.feedback_incorrect),node('p','Для зафіксованого вікна: '+number(lesson.practice.expected_value)+'. Допуск: '+number(lesson.practice.tolerance)+'.'));}
        for(const q of lesson.questions){const group=quiz.get(q.id),chosen=p.quiz.answers[q.id];for(const c of group.choices){c.input.checked=c.choice.id===chosen;delete c.label.dataset.result;if(r.quiz&&c.choice.id===chosen)c.label.dataset.result=chosen===q.correct_choice?'correct':'incorrect';}group.feedback.hidden=!r.quiz;if(r.quiz){const c=q.choices.find(v=>v.id===chosen);group.feedback.dataset.kind=chosen===q.correct_choice?'correct':'retry';group.feedback.replaceChildren(node('strong',chosen===q.correct_choice?'Правильно.':'Потрібно уточнити.'),node('p',c.feedback));}}
        const qs=el('quizSummary');qs.hidden=!r.quiz;if(r.quiz){qs.dataset.kind=r.quiz.correct===r.quiz.total?'correct':'retry';qs.textContent='Правильних відповідей: '+r.quiz.correct+' із '+r.quiz.total+'. Прочитай пояснення та за потреби спробуй знову.';}
        el('lessonSummary').replaceChildren(node('h3',r.completed===5?'Усі п’ять активностей опрацьовано':'Твій поточний підсумок'),node('p','Виконано активностей: '+r.completed+'/5.'),node('p',r.practice?'Числова вправа: '+(r.practice.correct?'правильно в межах допуску.':'потрібне виправлення.'):'Числову вправу ще не перевірено.'),node('p',r.quiz?'Самоперевірка: '+r.quiz.correct+'/3 правильних відповідей.':'Самоперевірку ще не завершено.'),node('p','Відкриті відповіді не оцінюються автоматично. Наявність тексту означає виконану активність, а не підтверджену правильність.'));
        const s=lesson.explore.stages[stage];fill('stageTitle',s.title);fill('stageBody',s.body);fill('stageTakeaway',s.takeaway);fill('stageEyebrow','Етап '+(stage+1)+' / 6');stageButtons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===stage));b.dataset.visited=String(p.explored.includes(i));});fill('stageVisitStatus','Відвідано '+p.explored.length+' із 6 етапів.');
        renderExperiment();storageStatus(session.status());
      }finally{writing=false;}
    }
    resetExperiment();render();
    globalThis.AVSCNNApp={getProgress:()=>session.get(),getResults:results,navigate:section=>navigate(section,false),getExperiment:()=>JSON.parse(JSON.stringify(experiment))};
  }catch(error){fatal(error);}
})();

/* Original local learner UI. Uses only embedded source data and browser storage. */
(function(){
  'use strict';
  const el=id=>document.getElementById(id),core=globalThis.AVSCourseCore,math=globalThis.AVSLabsCore;
  function node(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;}
  const fill=(id,text)=>{el(id).textContent=text;};
  function fatal(error){el('fatalError').hidden=false;fill('fatalError','Не вдалося відкрити урок: '+error.message+' Віднови повний пакет або відкрий текстовий lesson.md.');el('courseWorkspace').hidden=true;}
  try{
    if(!core||!math||!globalThis.AVSLabsData)throw Error('Немає модулів або вбудованих даних.');
    const bundle=math.validateBundle(globalThis.AVSLabsData,core);
    const entry=math.selectLesson(bundle,window.location.search,globalThis.AVSLabsDefaultLesson||'rnn_sequence');
    const {lesson,demo}=entry;const controls=math.optionsFor(demo);
    const invalid=new Set(),names={predict:'Передбач',explore:'Досліди',practice:'Порахуй',check:'Перевір себе',reflect:'Поясни'};
    let stage=0,option=controls.initial,writing=false,experiment;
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
    const selectedIndex=bundle.lessons.findIndex(item=>item.course_id===entry.course_id);
    el('lessonSelector').replaceChildren(...bundle.lessons.map(item=>{const op=node('option',item.lesson.title);op.value=item.course_id;return op;}));el('lessonSelector').value=entry.course_id;
    el('lessonSelector').onchange=()=>{const id=el('lessonSelector').value;if(bundle.lessons.some(item=>item.course_id===id))window.location.search='?lesson='+encodeURIComponent(id);};
    for(const [id,i] of [['previousLessonLink',selectedIndex-1],['nextLessonLink',selectedIndex+1]]){const item=bundle.lessons[i];el(id).hidden=!item;if(item){el(id).href='?lesson='+encodeURIComponent(item.course_id);el(id).textContent=(id==='previousLessonLink'?'← ':'')+item.lesson.title+(id==='nextLessonLink'?' →':'');}}
    fill('lessonEyebrow','Лабораторія '+(selectedIndex+1)+' / '+bundle.lessons.length+' · синтетичний приклад');
    const quiz=new Map();
    for(const [i,q] of lesson.questions.entries()){
      const field=node('fieldset',undefined,'question');field.append(node('legend',(i+1)+'. '+q.prompt));const choices=[];
      for(const c of q.choices){const label=node('label',undefined,'choice'),input=node('input');input.type='radio';input.name='quiz-'+q.id;input.value=c.id;input.id='quiz-'+q.id+'-'+c.id;label.htmlFor=input.id;input.onchange=()=>change({type:'quiz_answer',id:q.id,value:c.id});label.append(input,node('span',c.text));field.append(label);choices.push({input,label,choice:c});}
      const feedback=node('div',undefined,'feedback');feedback.hidden=true;feedback.setAttribute('aria-live','polite');field.append(feedback);el('questionList').append(field);quiz.set(q.id,{choices,feedback});
    }
    for(const [id,type] of [['prediction','prediction'],['reflection','reflection'],['practiceAnswer','practice_answer']])el(id).oninput=()=>change({type,value:el(id).value},id);
    el('checkPractice').onclick=()=>{if(ready())change({type:'practice_check'});};el('checkQuiz').onclick=()=>{if(ready())change({type:'quiz_check'});};
    el('previousSection').onclick=()=>navigate(core.SECTIONS[core.SECTIONS.indexOf(session.get().current_section)-1]);el('nextSection').onclick=()=>navigate(core.SECTIONS[core.SECTIONS.indexOf(session.get().current_section)+1]);
    fill('demoOptionLabel',controls.label);el('demoOption').replaceChildren(...controls.options.map(choice=>{const op=node('option',choice.label);op.value=choice.value;return op;}));
    function resetExperiment(){option=controls.initial;el('demoOption').value=option;}
    el('demoOption').onchange=()=>{const next=el('demoOption').value;if(!controls.options.some(choice=>choice.value===next)){el('demoOption').value=option;message('Невідомий параметр досліду.','error');return;}option=next;renderExperiment();};
    el('exportJSON').onclick=()=>{if(ready()){download(entry.course_id+'_progress.json',JSON.stringify(session.get(),null,2),'application/json');message('JSON підготовлено. Перевір завантаження браузера.');}};
    el('exportMD').onclick=()=>{if(ready()){download(entry.course_id+'_learning_notes.md',core.markdown(session.get(),lesson),'text/markdown;charset=utf-8');message('Нотатки підготовлено. Перевір завантаження браузера.');}};
    el('exportDemo').onclick=()=>download(entry.course_id+'_demo_data.json',JSON.stringify(demo,null,2),'application/json');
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
      experiment=math.runDemo(demo,option);fill('demoTitle',experiment.title);fill('demoSummary',experiment.summary);
      const t=experiment.trace[stage];fill('traceTitle',t.label);fill('traceDetail',t.detail);
      const head=node('tr');experiment.columns.forEach(label=>{const th=node('th',label);th.setAttribute('scope','col');head.append(th);});el('demoHead').replaceChildren(head);
      el('demoRows').replaceChildren(...experiment.rows.map(row=>{const tr=node('tr');row.forEach((value,i)=>{const cell=node(i===0?'th':'td',typeof value==='number'?number(value):String(value));if(i===0)cell.setAttribute('scope','row');tr.append(cell);});return tr;}));
      el('traceList').replaceChildren(...experiment.trace.map((item,i)=>{const li=node('li',undefined,i===stage?'active':'');li.append(node('strong',item.label),node('p',item.detail));return li;}));
      const probs=experiment.result.weights||experiment.result.probabilities;
      el('probabilityBars').hidden=!probs;if(probs){el('probabilityBars').replaceChildren(...probs.map((value,i)=>{const row=node('div',undefined,'probability-item'),bar=node('div',undefined,'probability-track'),span=node('span');span.style.width=(value*100)+'%';bar.append(span);bar.setAttribute('aria-hidden','true');row.append(node('span',demo.kind==='llm'?demo.parameters.tokens[i]:'Ключ '+i),bar,node('span',number(value),'probability-value'));return row;}));}
      el('evidenceView').hidden=!experiment.evidence;if(experiment.evidence)fill('evidenceCode',JSON.stringify(experiment.evidence,null,2));
    }
    function render(){
      if(writing)return;writing=true;
      try{
        const p=session.get(),r=results(),position=core.SECTIONS.indexOf(p.current_section);
        for(const section of core.SECTIONS){const nav=el('nav-'+section);nav.setAttribute('aria-label',names[section]+(r.done[section]?' — активність виконано':''));if(section===p.current_section)nav.setAttribute('aria-current','step');else nav.removeAttribute('aria-current');const done=nav.querySelector('.step-done');if(done)done.textContent=r.done[section]?'✓':'';el('panel-'+section).hidden=section!==p.current_section;}
        fill('progressText',r.completed+' із 5 активностей');el('progressFill').style.width=r.completed/5*100+'%';el('progressBar').setAttribute('aria-valuenow',String(r.completed));fill('sectionPosition','Крок '+(position+1)+' із 5');el('previousSection').disabled=position===0;el('nextSection').disabled=position===4;
        for(const [id,value] of [['prediction',p.prediction],['reflection',p.reflection],['practiceAnswer',p.practice.answer]])if(!invalid.has(id)&&el(id).value!==value)el(id).value=value;
        fill('predictionCounter',Array.from(el('prediction').value).length+' / 2000');fill('reflectionCounter',Array.from(el('reflection').value).length+' / 2000');fill('previousPrediction',p.prediction.trim()||'Початковий прогноз ще не записано.');
        const pf=el('practiceFeedback');pf.hidden=!r.practice;if(r.practice){pf.dataset.kind=r.practice.correct?'correct':'retry';pf.replaceChildren(node('strong',r.practice.correct?'Правильно в межах допуску.':'Перевір обчислення.'),node('p',r.practice.correct?lesson.practice.feedback_correct:lesson.practice.feedback_incorrect),node('p','Для фіксованих умов вправи: '+number(lesson.practice.expected_value)+'. Допуск: '+number(lesson.practice.tolerance)+'.'));}
        for(const q of lesson.questions){const group=quiz.get(q.id),chosen=p.quiz.answers[q.id];for(const c of group.choices){c.input.checked=c.choice.id===chosen;delete c.label.dataset.result;if(r.quiz&&c.choice.id===chosen)c.label.dataset.result=chosen===q.correct_choice?'correct':'incorrect';}group.feedback.hidden=!r.quiz;if(r.quiz){const c=q.choices.find(v=>v.id===chosen);group.feedback.dataset.kind=chosen===q.correct_choice?'correct':'retry';group.feedback.replaceChildren(node('strong',chosen===q.correct_choice?'Правильно.':'Потрібно уточнити.'),node('p',c.feedback));}}
        const qs=el('quizSummary');qs.hidden=!r.quiz;if(r.quiz){qs.dataset.kind=r.quiz.correct===r.quiz.total?'correct':'retry';qs.textContent='Правильних відповідей: '+r.quiz.correct+' із '+r.quiz.total+'. Прочитай пояснення та за потреби спробуй знову.';}
        el('lessonSummary').replaceChildren(node('h3',r.completed===5?'Усі п’ять активностей опрацьовано':'Твій поточний підсумок'),node('p','Виконано активностей: '+r.completed+'/5.'),node('p',r.practice?'Числова вправа: '+(r.practice.correct?'правильно в межах допуску.':'потрібне виправлення.'):'Числову вправу ще не перевірено.'),node('p',r.quiz?'Самоперевірка: '+r.quiz.correct+'/3 правильних відповідей.':'Самоперевірку ще не завершено.'),node('p','Відкриті відповіді не оцінюються автоматично. Наявність тексту означає виконану активність, а не підтверджену правильність.'));
        const s=lesson.explore.stages[stage];fill('stageTitle',s.title);fill('stageBody',s.body);fill('stageTakeaway',s.takeaway);fill('stageEyebrow','Етап '+(stage+1)+' / 6');stageButtons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===stage));b.dataset.visited=String(p.explored.includes(i));});fill('stageVisitStatus','Відвідано '+p.explored.length+' із 6 етапів.');
        renderExperiment();storageStatus(session.status());
      }finally{writing=false;}
    }
    resetExperiment();render();
    globalThis.AVSLabsApp={getProgress:()=>session.get(),getResults:results,navigate:section=>navigate(section,false),getExperiment:()=>JSON.parse(JSON.stringify(experiment)),getLessonId:()=>lesson.id};
  }catch(error){fatal(error);}
})();

/* Original, dependency-free state and validation for the AI Video Studio lesson. */
(function (root, factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.AVSCourseCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_BYTES=256*1024,MAX_TEXT=2000;
  const SECTIONS=Object.freeze(['predict','explore','practice','check','reflect']);
  const LAB_IDS=Object.freeze(['rnn-foundations','attention-foundations','llm-foundations','rag-foundations','mcp-foundations','agent-foundations','rl-foundations','dqn-foundations']);
  const copy=value=>JSON.parse(JSON.stringify(value));
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  function fail(message){throw new Error(message);}
  function unicode(s){
    for(let i=0;i<s.length;i++){
      const n=s.charCodeAt(i);
      if(n>=0xD800&&n<=0xDBFF){const next=s.charCodeAt(++i);if(!(next>=0xDC00&&next<=0xDFFF))fail('Текст містить пошкоджений Unicode.');}
      else if(n>=0xDC00&&n<=0xDFFF)fail('Текст містить пошкоджений Unicode.');
    }
    return s;
  }
  function string(v,label,max=MAX_TEXT){
    if(typeof v!=='string')fail(label+': очікується текст.');
    unicode(v);if(Array.from(v).length>max)fail(label+': забагато символів (межа '+max+').');
    return v;
  }
  function exact(o,keys,label){
    if(!record(o)||Object.keys(o).length!==keys.length||keys.some(k=>!own(o,k))||Object.keys(o).some(k=>!keys.includes(k)))fail(label+': неправильні поля.');
    for(const k of Object.keys(o))unicode(k);
  }
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  function mse(a,b){
    const x=a.flat(),y=b.flat();
    if(!x.length||x.length!==y.length||!x.every(finite)||!y.every(finite))fail('Неправильні числові дані для MSE.');
    return x.reduce((sum,v,i)=>sum+(v-y[i])**2,0)/x.length;
  }
  function validateLesson(lesson){
    if(!record(lesson)||lesson.schema!=='avs.lesson/1'||!['autoencoder-foundations','cnn-foundations',...LAB_IDS].includes(lesson.id)||lesson.version!==1)fail('Непідтримувана версія уроку.');
    string(lesson.title,'Назва',300);string(lesson.subtitle,'Опис',2000);
    if(!Array.isArray(lesson.outcomes)||!lesson.outcomes.length)fail('Немає навчальних цілей.');
    lesson.outcomes.forEach(v=>string(v,'Навчальна ціль'));
    for(const key of ['predict','reflection']){if(!record(lesson[key]))fail('Немає розділу '+key);string(lesson[key].prompt,'Завдання');}
    string(lesson.predict.hint,'Підказка');
    if(!Array.isArray(lesson.reflection.rubric))fail('Немає критеріїв рефлексії.');
    lesson.reflection.rubric.forEach(v=>string(v,'Критерій'));
    if(!record(lesson.explore)||!Array.isArray(lesson.explore.stages)||lesson.explore.stages.length!==6)fail('Очікується шість етапів пояснення.');
    string(lesson.explore.intro,'Вступ');
    lesson.explore.stages.forEach(s=>{if(!record(s))fail('Неправильний етап.');for(const k of ['title','body','takeaway'])string(s[k],'Етап '+k);});
    const p=lesson.practice;
    if(!record(p)||!finite(p.tolerance)||p.tolerance<=0||p.tolerance>0.001)fail('Помилка в числовій вправі.');
    if(lesson.id==='cnn-foundations'){
      const matrix=x=>Array.isArray(x)&&x.length===3&&x.every(row=>Array.isArray(row)&&row.length===3&&row.every(v=>finite(v)&&Math.abs(v)<=1000));
      if(p.kind!=='dot_product'||!matrix(p.patch)||!matrix(p.kernel)||!finite(p.bias)||Math.abs(p.bias)>1000||!finite(p.expected_value)||p.answer_min!==-1000||p.answer_max!==1000)fail('Помилка у вправі зі згортки.');
      const expected=p.patch.reduce((sum,row,i)=>sum+row.reduce((s,v,j)=>s+v*p.kernel[i][j],0),p.bias);
      if(Math.abs(expected-p.expected_value)>1e-10||expected<p.answer_min||expected>p.answer_max)fail('Ключ вправи не узгоджується з добутками.');
    }else if(LAB_IDS.includes(lesson.id)){
      if(p.kind!=='scalar'||!finite(p.expected_value)||p.answer_min!==-1000000||p.answer_max!==1000000||p.expected_value<p.answer_min||p.expected_value>p.answer_max||!record(p.parameters)||typeof p.calculator!=='string'||!['rnn_step','dot_product','uniform_probability','overlap','mean','remaining_budget','td_target','dqn_target'].includes(p.calculator))fail('Помилка в числовій вправі лабораторії.');
    }else if(!Array.isArray(p.input)||!Array.isArray(p.reconstruction)||p.input.length!==4||p.reconstruction.length!==4||!p.input.every(v=>finite(v)&&v>=0&&v<=1)||!p.reconstruction.every(v=>finite(v)&&v>=0&&v<=1)||!finite(p.expected_mse)||Math.abs(mse(p.input,p.reconstruction)-p.expected_mse)>1e-10)fail('Помилка в числовій вправі.');
    for(const k of ['prompt','hint','feedback_correct','feedback_incorrect','python'])string(p[k],'Вправа '+k,8000);
    if(!Array.isArray(lesson.questions)||lesson.questions.length!==3)fail('Очікується три запитання.');
    const ids=new Set();
    for(const q of lesson.questions){
      if(!record(q)||typeof q.id!=='string'||!/^[a-z][a-z0-9_-]{0,30}$/.test(q.id)||ids.has(q.id))fail('Неправильний ідентифікатор запитання.');
      ids.add(q.id);string(q.prompt,'Запитання');
      if(!Array.isArray(q.choices)||q.choices.length!==3)fail('Очікується три варіанти відповіді.');
      const choices=new Set();
      for(const c of q.choices){if(!record(c)||typeof c.id!=='string'||!/^[a-z][a-z0-9_-]{0,30}$/.test(c.id)||choices.has(c.id))fail('Неправильний варіант відповіді.');choices.add(c.id);string(c.text,'Варіант');string(c.feedback,'Пояснення');}
      if(!choices.has(q.correct_choice))fail('Не знайдено ключа відповіді.');
    }
    return lesson;
  }
  function validateDemo(demo){
    const matrix=x=>Array.isArray(x)&&x.length===16&&x.every(row=>Array.isArray(row)&&row.length===16&&row.every(v=>finite(v)&&v>=0&&v<=1));
    if(!record(demo)||!matrix(demo.input)||!matrix(demo.reconstruction)||!Array.isArray(demo.latent)||demo.latent.length!==8||!demo.latent.every(finite)||!Array.isArray(demo.encoder_hidden)||demo.encoder_hidden.length!==64||!demo.encoder_hidden.every(v=>finite(v)&&v>=-1&&v<=1))fail('Неправильні збережені дані автоенкодера.');
    if(!finite(demo.sample_mse)||Math.abs(mse(demo.input,demo.reconstruction)-demo.sample_mse)>1e-6)fail('MSE зразка не узгоджується з пікселями.');
    for(const k of ['train_mse_final','validation_mse_final'])if(!finite(demo[k])||demo[k]<0)fail('Неправильна метрика вибірки.');
    if(!Array.isArray(demo.checkpoints)||demo.checkpoints.length<2||demo.checkpoints.length>100)fail('Немає збережених кроків.');
    let previous=-1;
    for(const cp of demo.checkpoints){
      if(!record(cp)||!matrix(cp.reconstruction)||!Number.isInteger(cp.step)||cp.step<=previous||!finite(cp.loss)||cp.loss<0||!finite(cp.sample_mse)||Math.abs(mse(demo.input,cp.reconstruction)-cp.sample_mse)>1e-6)fail('Пошкоджений записаний крок.');
      previous=cp.step;
    }
    if(!Array.isArray(demo.loss_curve)||demo.loss_curve.length<2||!demo.loss_curve.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite)&&p[0]>=0&&p[1]>=0))fail('Пошкоджена крива навчання.');
    return demo;
  }
  function blank(lesson){return {schema:'avs.progress/1',lesson_id:lesson.id,lesson_version:lesson.version,current_section:'predict',prediction:'',explored:[],practice:{answer:'',checked:false},quiz:{answers:{},checked:false},reflection:''};}
  function numberAnswer(text,lesson){
    string(text,'Числова відповідь',64);
    const cnn=lesson?.id==='cnn-foundations',lab=LAB_IDS.includes(lesson?.id),signed=cnn||lab;
    const value=signed?text.trim().replace(/^−/,'-'):text.trim();
    const pattern=signed?/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/:/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;
    const min=lab?-1000000:cnn?-1000:0,max=lab?1000000:cnn?1000:1;
    if(!pattern.test(value))fail(signed?'Введи одне звичайне число; мінус, кома й крапка підтримуються.':'Введи одне число від 0 до 1. Десяткову кому також можна використовувати.');
    const n=Number(value.replace(',','.'));
    if(!Number.isFinite(n)||n<min||n>max)fail(signed?'Відповідь має бути від '+min+' до '+max+'.':'Для цієї вправи MSE має бути від 0 до 1.');return n;
  }
  function normalize(raw,lesson){
    exact(raw,['schema','lesson_id','lesson_version','current_section','prediction','explored','practice','quiz','reflection'],'Прогрес');
    if(raw.schema!=='avs.progress/1'||raw.lesson_id!==lesson.id||raw.lesson_version!==lesson.version)fail('Цей прогрес належить іншому уроку або версії.');
    if(!SECTIONS.includes(raw.current_section))fail('Невідомий розділ уроку.');
    string(raw.prediction,'Прогноз');string(raw.reflection,'Підсумок');
    if(!Array.isArray(raw.explored)||raw.explored.length>6||!raw.explored.every(v=>Number.isInteger(v)&&v>=0&&v<6)||new Set(raw.explored).size!==raw.explored.length)fail('Неправильні відвідані етапи.');
    exact(raw.practice,['answer','checked'],'Числова вправа');string(raw.practice.answer,'Числова відповідь',64);
    if(typeof raw.practice.checked!=='boolean')fail('Неправильний стан перевірки вправи.');
    if(raw.practice.checked)numberAnswer(raw.practice.answer,lesson);
    exact(raw.quiz,['answers','checked'],'Самоперевірка');
    if(!record(raw.quiz.answers)||typeof raw.quiz.checked!=='boolean')fail('Неправильні відповіді самоперевірки.');
    const questions=new Map(lesson.questions.map(q=>[q.id,q]));
    for(const [key,value] of Object.entries(raw.quiz.answers)){
      unicode(key);if(!questions.has(key)||typeof value!=='string'||!questions.get(key).choices.some(c=>c.id===value))fail('Невідомий варіант відповіді.');
    }
    if(raw.quiz.checked&&lesson.questions.some(q=>!own(raw.quiz.answers,q.id)))fail('Для перевіреного тесту потрібні всі три відповіді.');
    const result=copy(raw);if(new TextEncoder().encode(JSON.stringify(result)).length>MAX_BYTES)fail('Прогрес перевищує 256 KiB.');return result;
  }
  function parse(text,lesson){
    if(typeof text!=='string')fail('Очікується JSON-текст.');unicode(text);
    if(new TextEncoder().encode(text).length>MAX_BYTES)fail('JSON перевищує 256 KiB.');
    let value;try{value=JSON.parse(text.replace(/^\uFEFF/,''));}catch(error){fail('Не вдалося прочитати JSON прогресу.');}
    return normalize(value,lesson);
  }
  function update(state,action,lesson){
    const next=copy(state);
    switch(action.type){
      case 'section': next.current_section=action.value;break;
      case 'prediction': next.prediction=action.value;break;
      case 'reflection': next.reflection=action.value;break;
      case 'visit': if(!next.explored.includes(action.index))next.explored.push(action.index);break;
      case 'practice_answer': next.practice.answer=action.value;next.practice.checked=false;break;
      case 'practice_check': numberAnswer(next.practice.answer,lesson);next.practice.checked=true;break;
      case 'quiz_answer': if(!lesson.questions.some(q=>q.id===action.id))fail('Невідоме запитання.');next.quiz.answers[action.id]=action.value;next.quiz.checked=false;break;
      case 'quiz_check': next.quiz.checked=true;break;
      default: fail('Невідома дія.');
    }
    return normalize(next,lesson);
  }
  function results(progress,lesson){
    const p=normalize(progress,lesson);
    const expected=lesson.id==='autoencoder-foundations'?lesson.practice.expected_mse:lesson.practice.expected_value;
    const practice=p.practice.checked?{value:numberAnswer(p.practice.answer,lesson),correct:Math.abs(numberAnswer(p.practice.answer,lesson)-expected)<=lesson.practice.tolerance}:null;
    const quiz=p.quiz.checked?{correct:lesson.questions.filter(q=>p.quiz.answers[q.id]===q.correct_choice).length,total:lesson.questions.length}:null;
    const done={predict:!!p.prediction.trim(),explore:p.explored.length===6,practice:!!practice,check:!!quiz,reflect:!!p.reflection.trim()};
    return {practice,quiz,done,completed:Object.values(done).filter(Boolean).length,total:5};
  }
  function key(lesson){return 'avs.lesson-progress.'+lesson.id+'.v'+lesson.version;}
  function session(lesson,options={}){
    validateLesson(lesson);
    let state=blank(lesson),unsaved=false,status={kind:'neutral',message:'Прогрес зберігається тільки у цьому браузері.'};
    const getStorage=options.getStorage||(()=>options.storage);
    const statusChanged=()=>{if(options.onStatus)options.onStatus({...status});};
    function save(){
      try{const storage=getStorage();if(!storage)throw Error('Storage unavailable');storage.setItem(key(lesson),JSON.stringify(state));unsaved=false;status={kind:'ok',message:'Збережено в цьому браузері. Для переносної копії завантаж JSON.'};}
      catch(error){unsaved=true;status={kind:'warning',message:'Зміни є лише в пам’яті: браузер не дозволив збереження. Завантаж JSON перед виходом.'};}
      statusChanged();return !unsaved;
    }
    function load(){
      try{
        const storage=getStorage();if(!storage)throw Error('Storage unavailable');const raw=storage.getItem(key(lesson));
        if(raw!==null){state=parse(raw,lesson);status={kind:'ok',message:'Відновлено локальний прогрес цього уроку.'};}
      }catch(error){status={kind:'warning',message:'Локальний прогрес недоступний або пошкоджений. Попередній запис не змінено; можна імпортувати власну JSON-копію.'};}
      statusChanged();return copy(state);
    }
    return {
      load,get:()=>copy(state),status:()=>({...status}),hasUnsaved:()=>unsaved,
      dispatch(action){const candidate=update(state,action,lesson);state=candidate;save();return copy(state);},
      replace(candidate){const validated=normalize(candidate,lesson);state=validated;save();return copy(state);},
      reset(){state=blank(lesson);try{const storage=getStorage();if(!storage)throw Error('Storage unavailable');storage.removeItem(key(lesson));unsaved=false;status={kind:'ok',message:'Локальний прогрес цього уроку очищено.'};}catch(error){unsaved=true;status={kind:'warning',message:'Новий початок відкрито в пам’яті. Браузер не дозволив очистити збережений запис.'};}statusChanged();return copy(state);}
    };
  }
  function markdown(progress,lesson,date=new Date()){
    const p=normalize(progress,lesson),r=results(p,lesson);
    const escaped=s=>String(s).replace(/([\\`*_{}\[\]()#+.!|>~-])/g,'\\$1').replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const block=s=>{const runs=s.match(/`+/g)||[];const fence='`'.repeat(Math.max(3,...runs.map(v=>v.length+1)));return fence+'text\n'+s+'\n'+fence;};
    const lines=['# '+escaped(lesson.title),'','Дата експорту: '+date.toISOString(),'','Виконані активності: '+r.completed+'/5. Це опис виконання, а не сертифікат або оцінка відкритих відповідей.','','## Початковий прогноз','',block(p.prediction||'Не заповнено.'),'','## Дослідження','','Відвідано етапів: '+p.explored.length+'/6. '+(lesson.id==='autoencoder-foundations'?'Показані дані походять зі збереженого синтетичного експерименту.':lesson.id==='cnn-foundations'?'Результати обчислено на заданій синтетичній матриці та фіксованому фільтрі; навчання моделі немає.':'Результати обчислено на синтетичному навчальному прикладі. Зовнішні моделі, сервери й агенти не запускались.'),'','## Числова вправа','',block(p.practice.answer||'Не заповнено.'),'',r.practice?(r.practice.correct?'Відповідь у межах допуску.':'Відповідь перевірено; потрібне виправлення.'):'Перевірку не виконано.','','## Самоперевірка','',r.quiz?'Правильних відповідей: '+r.quiz.correct+'/'+r.quiz.total+'.':'Перевірку не виконано.'];
    for(const q of lesson.questions){const choice=q.choices.find(c=>c.id===p.quiz.answers[q.id]);lines.push('','### '+escaped(q.prompt),'',choice?escaped(choice.text):'Відповідь не вибрано.');if(r.quiz&&choice)lines.push('',escaped(choice.feedback));}
    lines.push('','## Підсумкове пояснення','',block(p.reflection||'Не заповнено.'),'','Відкриті відповіді потребують самоперевірки або відгуку викладача. Файл завантажено локально; автоматичного надсилання немає.','');
    return lines.join('\n');
  }
  return {MAX_BYTES,MAX_TEXT,SECTIONS,validateLesson,validateDemo,mse,blank,numberAnswer,normalize,parse,update,results,key,session,markdown};
});

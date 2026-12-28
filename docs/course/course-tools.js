/* Local course backups and review. Import previews data; it never writes lesson storage. */
(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.AVSCourseTools=api;
  if(typeof document!=='undefined')api.mount(document,root.AVSCatalogData,root.AVSCourseCore,()=>root.localStorage,root);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_BYTES=3*1024*1024;
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function require(ok,message){if(!ok)throw Error(message);}
  function exact(obj,keys,label){require(object(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(obj,k)),label+': неправильні поля.');}
  function lessonList(data,core){
    require(data?.schema==='avs.catalog/1'&&data.course_id==='ai_foundations'&&Array.isArray(data.modules),'Неправильний каталог.');
    const lessons=data.modules.flatMap(m=>m.lessons).filter(l=>l.status==='authored').map(l=>l.lesson);
    require(lessons.length===10&&new Set(lessons.map(l=>l.id)).size===10,'Очікується десять різних уроків.');lessons.forEach(l=>core.validateLesson(l));return lessons;
  }
  function normalize(raw,data,core){
    exact(raw,['schema','course_id','version','exported_at','lessons'],'Копія курсу');
    require(raw.schema==='avs.course-backup/1'&&raw.course_id==='ai_foundations'&&raw.version===1,'Непідтримувана копія курсу.');
    require(typeof raw.exported_at==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(raw.exported_at)&&Number.isFinite(Date.parse(raw.exported_at)),'Неправильна дата копії.');
    require(new Date(raw.exported_at).toISOString()===raw.exported_at,'Дата копії не існує у календарі.');
    const lessons=lessonList(data,core),registry=new Map(lessons.map(l=>[l.id,l]));
    require(Array.isArray(raw.lessons)&&raw.lessons.length===lessons.length,'Повна копія має містити всі десять уроків.');
    const seen=new Set(),states=[];
    for(const state of raw.lessons){
      require(object(state)&&typeof state.lesson_id==='string'&&registry.has(state.lesson_id)&&!seen.has(state.lesson_id),'У копії є невідомий або повторений урок.');
      seen.add(state.lesson_id);states.push(core.normalize(state,registry.get(state.lesson_id)));
    }
    const byId=new Map(states.map(s=>[s.lesson_id,s]));
    const result={schema:'avs.course-backup/1',course_id:'ai_foundations',version:1,exported_at:raw.exported_at,lessons:lessons.map(l=>byId.get(l.id))};
    require(new TextEncoder().encode(JSON.stringify(result)).length<=MAX_BYTES,'Копія перевищує 3 MiB.');return result;
  }
  function parse(text,data,core){
    require(typeof text==='string'&&new TextEncoder().encode(text).length<=MAX_BYTES,'Копія має бути JSON-файлом до 3 MiB.');
    let raw;try{raw=JSON.parse(text.replace(/^\uFEFF/,''));}catch(error){throw Error('Не вдалося прочитати JSON копії.');}
    return normalize(raw,data,core);
  }
  function capture(data,core,getStorage,date=new Date()){
    const lessons=lessonList(data,core),storage=getStorage();require(storage&&typeof storage.getItem==='function','Локальне сховище недоступне. Збережи відповіді окремо у відкритих уроках.');
    const states=lessons.map(lesson=>{
      let raw;try{raw=storage.getItem(core.key(lesson));}catch(error){throw Error('Не вдалося прочитати прогрес: '+lesson.title+'.');}
      if(raw===null)return core.blank(lesson);
      try{return core.parse(raw,lesson);}catch(error){throw Error('Пошкоджений локальний запис уроку «'+lesson.title+'». Відкрий цей урок або власну JSON-копію; неповну резервну копію не створено.');}
    });
    return normalize({schema:'avs.course-backup/1',course_id:'ai_foundations',version:1,exported_at:date.toISOString(),lessons:states},data,core);
  }
  function summary(backup,data,core){
    const b=normalize(backup,data,core),lessons=lessonList(data,core);let completed=0,correct=0,checked=0;
    const rows=b.lessons.map((s,i)=>{const r=core.results(s,lessons[i]);completed+=r.completed;if(r.practice){checked++;if(r.practice.correct)correct++;}if(r.quiz){checked+=r.quiz.total;correct+=r.quiz.correct;}return {id:s.lesson_id,title:lessons[i].title,completed:r.completed,practice:r.practice,quiz:r.quiz};});
    return {completed,total:50,correct,checked,rows};
  }
  function extract(backup,id,data,core){const b=normalize(backup,data,core),s=b.lessons.find(p=>p.lesson_id===id);require(!!s,'Урок не знайдено у копії.');return JSON.stringify(s,null,2);}
  function markdown(backup,data,core){
    const b=normalize(backup,data,core),s=summary(b,data,core),lessons=lessonList(data,core),date=new Date(b.exported_at);
    const lines=['# Мій курс: як працює штучний інтелект','','Дата копії: '+b.exported_at,'','Опрацьовано активностей: '+s.completed+'/'+s.total+'.','Перевірених числових і закритих відповідей: '+s.checked+'; правильних серед них: '+s.correct+'.','','Відкриті відповіді не оцінюються автоматично. Це навчальні нотатки, а не сертифікат або перевірка особи автора.',''];
    b.lessons.forEach((p,i)=>lines.push('---','',core.markdown(p,lessons[i],date)));return lines.join('\n');
  }
  function mount(doc,data,core,getStorage,host){
    const el=id=>doc.getElementById(id);let preview=null,request=0;
    function message(value,kind='info'){el('backupMessage').textContent=value;el('backupMessage').dataset.kind=kind;el('backupMessage').hidden=!value;}
    function download(name,value,type){const blob=new Blob([value],{type}),url=URL.createObjectURL(blob),a=doc.createElement('a');a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    function attempt(action){try{action();}catch(error){message(error.message,'error');}}
    try{
      lessonList(data,core);
      el('exportCourseJSON').onclick=()=>attempt(()=>{const b=capture(data,core,getStorage);download('AI_Studio_Course_Backup.json',JSON.stringify(b,null,2),'application/json');message('Повну копію підготовлено. Перевір завантаження браузера.');});
      el('exportCourseMD').onclick=()=>attempt(()=>{download('AI_Studio_Course_Notes.md',markdown(capture(data,core,getStorage),data,core),'text/markdown;charset=utf-8');message('Підсумок поточних відповідей підготовлено.');});
      el('openCourseBackup').onclick=()=>el('courseBackupFile').click();
      el('courseBackupFile').onchange=async()=>{
        const token=++request,file=el('courseBackupFile').files?.[0];el('courseBackupFile').value='';if(!file)return;
        try{
          require(typeof file.size==='number'&&Number.isFinite(file.size)&&file.size>=0&&file.size<=MAX_BYTES,'Копія має бути не більшою за 3 MiB.');
          const candidate=parse(await file.text(),data,core);if(token!==request)return;
          preview=candidate;const s=summary(preview,data,core),select=el('backupLesson');
          select.replaceChildren(...s.rows.map(row=>{const option=doc.createElement('option');option.value=row.id;option.textContent=row.title+' · '+row.completed+'/5 активностей';return option;}));select.value=s.rows[0].id;
          el('backupSummary').textContent='У копії: '+s.completed+'/50 активностей; правильних відповідей '+s.correct+' із '+s.checked+' перевірених. Поточне локальне збереження не змінено.';el('backupPreview').hidden=false;message('Копію відкрито тільки для перегляду.');
        }catch(error){if(token===request)message(error.message,'error');}
      };
      el('extractLessonJSON').onclick=()=>attempt(()=>{require(!!preview,'Спочатку відкрий копію.');const id=el('backupLesson').value;const value=extract(preview,id,data,core);download(id+'_progress.json',value,'application/json');message('JSON одного уроку підготовлено. Для відновлення відкрий його в цьому уроці.');});
      el('exportBackupMD').onclick=()=>attempt(()=>{require(!!preview,'Спочатку відкрий копію.');download('AI_Studio_Backup_Notes.md',markdown(preview,data,core),'text/markdown;charset=utf-8');message('Підсумок із відкритої копії підготовлено.');});
      el('closeBackup').onclick=()=>{request++;preview=null;el('backupPreview').hidden=true;el('backupLesson').replaceChildren();message('Перегляд закрито. Поточні відповіді залишилися без змін.');};
    }catch(error){message('Робота з копіями недоступна: '+error.message,'error');}
  }
  return {MAX_BYTES,lessonList,normalize,parse,capture,summary,extract,markdown,mount};
});

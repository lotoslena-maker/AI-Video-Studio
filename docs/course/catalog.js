/* Read-only catalog of independent lesson progress. No requests or storage writes. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.AVSCatalog=api;
  if(typeof document!=='undefined')api.mount(document,root.AVSCatalogData,root.AVSCourseCore,()=>root.localStorage,root);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const allowed=new Map([['autoencoder_worked',{id:'autoencoder-foundations',href:'../learn/index.html'}],['cnn_features',{id:'cnn-foundations',href:'../learn/cnn/index.html'}]]);
  for(const [course,id] of Object.entries({rnn_sequence:'rnn-foundations',transformer_attention:'attention-foundations',llm_limits:'llm-foundations',rag_evidence:'rag-foundations',mcp_tools:'mcp-foundations',agent_control:'agent-foundations',rl_feedback:'rl-foundations',dqn_target:'dqn-foundations'}))allowed.set(course,{id,href:'../learn/labs/index.html?lesson='+course});
  function validate(data,core){
    if(!data||data.schema!=='avs.catalog/1'||data.course_id!=='ai_foundations'||!Array.isArray(data.modules)||!core)throw Error('Немає даних каталогу або спільного модуля уроків.');
    const ids=new Set();let authored=0;
    for(const m of data.modules){
      if(!m||typeof m.title!=='string'||typeof m.outcome!=='string'||!Array.isArray(m.lessons))throw Error('Пошкоджений модуль курсу.');
      for(const l of m.lessons){
        if(!l||typeof l.id!=='string'||ids.has(l.id)||typeof l.title!=='string')throw Error('Пошкоджений запис уроку.');ids.add(l.id);
        if(l.status==='authored'){
          const route=allowed.get(l.id);if(!route||l.href!==route.href||l.lesson?.id!==route.id||l.lesson?.version!==1)throw Error('Невідомий маршрут уроку.');
          core.validateLesson(l.lesson);authored++;
        }else if(l.status!=='planned'||l.href||l.lesson)throw Error('Невідомий статус уроку.');
      }
    }
    if(authored!==10||ids.size!==10)throw Error('Каталог має містити десять доступних уроків.');
    return data;
  }
  function progress(lesson,core,getStorage){
    try{
      const storage=getStorage();if(!storage)throw Error('Storage unavailable');
      const raw=storage.getItem(core.key(lesson));
      if(raw===null)return {status:'new',completed:0,total:5,label:'Ще не розпочато'};
      const state=core.parse(raw,lesson),r=core.results(state,lesson);
      return {status:'saved',completed:r.completed,total:5,label:r.completed+' із 5 активностей; правильність — в уроці'};
    }catch(error){return {status:'unavailable',completed:null,total:5,label:'Локальний прогрес недоступний або пошкоджений. Відкрий урок чи власну JSON-копію.'};}
  }
  function mount(doc,data,core,getStorage,host){
    const byId=id=>doc.getElementById(id);
    const node=(tag,text,className)=>{const x=doc.createElement(tag);if(text!==undefined)x.textContent=text;if(className)x.className=className;return x;};
    try{
      validate(data,core);
      const cards=[];
      data.modules.forEach((m,i)=>{
        const section=node('section',undefined,'module'),head=node('div',undefined,'module-heading');
        head.append(node('span',String(i+1).padStart(2,'0'),'module-number'),node('h2',m.title));section.append(head,node('p',m.outcome,'module-outcome'));
        const grid=node('div',undefined,'lesson-grid');
        for(const l of m.lessons){
          const ready=l.status==='authored',card=node('article',undefined,'lesson-card'+(ready?'':' planned'));
          const top=node('div',undefined,'card-top');top.append(node('span',ready?'Доступний урок':'Заплановано','status'),node('span',ready?'≈ '+l.minutes+' хв':'Матеріали готуються'));card.append(top,node('h3',l.title));
          if(ready){
            card.append(node('p',l.lesson.subtitle,'card-summary'));
            const label=node('p',undefined,'card-progress'),track=node('div',undefined,'track'),fill=node('span');track.append(fill);
            track.setAttribute('role','progressbar');track.setAttribute('aria-label','Виконані активності: '+l.title);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','5');
            const link=node('a','Відкрити урок →','card-action');link.href=l.href;card.append(label,track,link);cards.push({lesson:l.lesson,label,track,fill,link});
          }else card.append(node('p','Урок ще не підготовлений для проходження.','card-summary'),node('span','Буде додано після розроблення та перевірки','planned-label'));
          grid.append(card);
        }
        section.append(grid);byId('moduleList').append(section);
      });
      function refresh(){
        let completed=0,unknown=0;
        for(const c of cards){
          const p=progress(c.lesson,core,getStorage);c.label.textContent=p.label;c.track.hidden=p.completed===null;
          if(p.completed===null){unknown++;c.track.removeAttribute('aria-valuenow');}else{completed+=p.completed;c.fill.style.width=(p.completed/5*100)+'%';c.track.setAttribute('aria-valuenow',String(p.completed));}
          c.link.textContent=p.status==='saved'?'Продовжити урок →':'Відкрити урок →';
        }
        byId('courseSummary').textContent=unknown?'Доступні '+cards.length+' уроків. Частину локального прогресу не вдалося прочитати.':'Виконано '+completed+' із '+(cards.length*5)+' активностей у '+cards.length+' уроках. Правильність відповідей дивись окремо в уроці.';
      }
      byId('refreshProgress').onclick=refresh;refresh();
      host.addEventListener('storage',refresh);
      doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')refresh();});
    }catch(error){byId('catalogError').textContent='Каталог не вдалося відкрити: '+error.message;byId('catalogError').hidden=false;byId('courseSummary').textContent='Перевір комплект файлів курсу.';}
  }
  return {validate,progress,mount};
});

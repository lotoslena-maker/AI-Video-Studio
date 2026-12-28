'use strict';
// Runs the real course modules in Node. The DOM/canvas stand-ins are not a browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const ROOT=path.resolve(__dirname,'..');
const core=require('../docs/learn/course-core.js');
const lesson=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/lesson-data.json'),'utf8'));
const demo=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/data/autoencoder-demo.json'),'utf8'));
const clone=v=>JSON.parse(JSON.stringify(v));
function storage(initial){const values=new Map(initial||[]);return {values,getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};}
function answered(){let p=core.blank(lesson);p.prediction='Очікую часткової втрати деталей.';p.explored=[0,1,2,3,4,5];p.practice={answer:'0,015625',checked:true};p.quiz={answers:Object.fromEntries(lesson.questions.map(q=>[q.id,q.correct_choice])),checked:true};p.reflection='Для ширшого висновку потрібна незалежна вибірка.';return p;}

function app({saved=storage(),accept=true,blockedStorage=false,brokenData=false}={}){
  const nodes=new Map(),created=[],events=new Map(),downloads=[];let prompts=0;
  const drawing=new Proxy({}, {get:(t,key)=>key in t?t[key]:()=>{},set:(t,key,v)=>(t[key]=v,true)});
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.attributes={};this.hidden=false;this.value='';this.files=[];this.disabled=false;this.textContent='';created.push(this);}
    set id(v){this._id=v;nodes.set(v,this);}get id(){return this._id;}
    append(...v){this.children.push(...v);}replaceChildren(...v){this.children=[...v];}
    setAttribute(k,v){this.attributes[k]=String(v);}removeAttribute(k){delete this.attributes[k];}
    querySelector(selector){return selector==='.step-done'?this.children.find(c=>c.className==='step-done')||null:null;}
    getContext(){return drawing;}focus(){this.focused=true;}click(){this.onclick?.();}remove(){this.removed=true;}
  }
  const get=id=>{if(!nodes.has(id)){const e=new Element(id);e.id=id;}return nodes.get(id);};
  // Initial visibility comes from the real markup.
  const html=fs.readFileSync(path.join(ROOT,'docs/learn/index.html'),'utf8');
  for(const m of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){get(m[1]).hidden=/\shidden(?:\s|>)/.test(m[0]);}
  for(const s of core.SECTIONS){const e=new Element('span');e.className='step-done';get('nav-'+s).append(e);}
  const window={addEventListener:(name,fn)=>events.set(name,fn)};
  Object.defineProperty(window,'localStorage',{get(){if(blockedStorage)throw Error('Denied');return saved;}});
  const data={lesson:clone(lesson),demo:clone(demo)};if(brokenData)data.demo.sample_mse=50;
  const ctx=vm.createContext({AVSCourseCore:core,AVSCourseData:data,console,window,Blob,TextEncoder,Uint8Array,
    document:{body:new Element('body'),getElementById:get,createElement:tag=>new Element(tag),title:'',baseURI:'https://fixture.invalid/docs/learn/index.html'},
    URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:fixture';},revokeObjectURL:()=>{}},
    setTimeout:fn=>fn(),confirm:()=>{prompts++;return accept;}
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT,'docs/learn/course-ui.js'),'utf8'),ctx,{filename:'course-ui.js'});
  function input(id,value){get(id).value=value;get(id).oninput();}
  return {ctx,get,created,events,downloads,saved,input,prompts:()=>prompts,state:()=>ctx.AVSCourseApp?.getProgress(),results:()=>ctx.AVSCourseApp?.getResults()};
}

test('authored lesson and recorded arrays are mathematically coherent',()=>{
  assert.equal(core.validateLesson(lesson),lesson);assert.equal(core.validateDemo(demo),demo);
  assert.ok(Math.abs(core.mse(lesson.practice.input,lesson.practice.reconstruction)-0.015625)<1e-12);
  const bad=clone(demo);bad.sample_mse+=.01;assert.throws(()=>core.validateDemo(bad),/MSE/);
  const cp=clone(demo);cp.checkpoints[2].sample_mse+=.01;assert.throws(()=>core.validateDemo(cp));
});

test('decimal comma and point are accepted without interpreting expressions',()=>{
  for(const s of ['0.015625','0,015625',' .015625 '])assert.equal(core.numberAnswer(s),.015625);
  for(const s of ['','1/64','NaN','Infinity','1e3','-1','1,2,3','2','true'])assert.throws(()=>core.numberAnswer(s));
});

test('progress rejects foreign identity, unsupported keys, fake scores and wrong types',()=>{
  for(const change of [p=>p.lesson_id='other',p=>p.lesson_version=2,p=>p.score=100,p=>p.current_section='certificate',p=>p.quiz.score=3,p=>p.practice.checked=1,p=>p.explored=[0,0],p=>p.quiz.answers.q1='not_a_choice',p=>p.explored=[6]]){
    const p=answered();change(p);assert.throws(()=>core.normalize(p,lesson));
  }
  const polluted=JSON.parse(JSON.stringify(answered()).replace('"schema":','"__proto__":{"x":true},"schema":'));
  assert.throws(()=>core.normalize(polluted,lesson));assert.equal({}.x,undefined);
});

test('Unicode limit counts code points and malformed strings are rejected',()=>{
  const p=core.blank(lesson);p.prediction='😀'.repeat(2000);assert.equal(core.normalize(p,lesson).prediction,p.prediction);
  p.prediction+='😀';assert.throws(()=>core.normalize(p,lesson));
  p.prediction='x\ud800';assert.throws(()=>core.normalize(p,lesson));
  assert.throws(()=>core.parse(' '.repeat(core.MAX_BYTES+1),lesson));
});

test('activity completion is separate from formative correctness',()=>{
  const p=answered();p.practice.answer='0.5';for(const q of lesson.questions)p.quiz.answers[q.id]=q.choices.find(c=>c.id!==q.correct_choice).id;
  const r=core.results(p,lesson);assert.equal(r.completed,5);assert.equal(r.practice.correct,false);assert.equal(r.quiz.correct,0);
  const untouched=core.blank(lesson);untouched.current_section='reflect';assert.equal(core.results(untouched,lesson).completed,0);
});

test('editing checked answers invalidates results until rechecked',()=>{
  let p=core.update(answered(),{type:'practice_answer',value:'0.3'},lesson);assert.equal(core.results(p,lesson).practice,null);
  p=core.update(p,{type:'quiz_answer',id:lesson.questions[0].id,value:lesson.questions[0].choices[0].id},lesson);assert.equal(core.results(p,lesson).quiz,null);
  assert.throws(()=>core.update(core.blank(lesson),{type:'quiz_check'},lesson));
  assert.throws(()=>core.update(core.blank(lesson),{type:'practice_check'},lesson));
});

test('session roundtrip restores all state and failed writes keep the stored good version',()=>{
  const saved=storage(),s=core.session(lesson,{storage:saved});s.load();s.replace(answered());
  assert.deepEqual(core.session(lesson,{storage:saved}).load(),answered());
  const before=saved.getItem(core.key(lesson));saved.setItem=()=>{throw Error('Quota exceeded');};
  s.dispatch({type:'prediction',value:'Нова думка'});assert.equal(s.get().prediction,'Нова думка');assert.equal(s.hasUnsaved(),true);assert.equal(saved.getItem(core.key(lesson)),before);
});

test('corrupt or denied local storage does not crash and reset is scoped',()=>{
  const saved=storage([[core.key(lesson),'{broken'],['unrelated','keep']]);const s=core.session(lesson,{storage:saved});s.load();assert.equal(s.status().kind,'warning');assert.equal(saved.getItem(core.key(lesson)),'{broken');
  s.reset();assert.equal(saved.getItem('unrelated'),'keep');assert.equal(saved.getItem(core.key(lesson)),null);
  const unavailable=core.session(lesson,{getStorage:()=>{throw Error('Denied');}});assert.doesNotThrow(()=>unavailable.load());unavailable.dispatch({type:'prediction',value:'Текст'});assert.equal(unavailable.hasUnsaved(),true);
});

test('invalid replacement is atomic and scores are recomputed from legitimate selections',()=>{
  const s=core.session(lesson,{storage:storage()});s.replace(answered());const before=s.get();
  const bad=answered();bad.quiz.answers.q1='arbitrary';assert.throws(()=>s.replace(bad));assert.deepEqual(s.get(),before);
  const imported=answered();imported.quiz.answers[lesson.questions[0].id]=lesson.questions[0].choices.find(c=>c.id!==lesson.questions[0].correct_choice).id;
  s.replace(core.parse(JSON.stringify(imported),lesson));assert.equal(core.results(s.get(),lesson).quiz.correct,2);
});

test('Markdown export fences learner text and reports activities without certifying answers',()=>{
  const p=answered();p.prediction='<script>alert(1)</script>\n```\n# Heading';
  const md=core.markdown(p,lesson,new Date('2026-12-28T00:00:00Z'));
  assert.match(md,/````text\n<script>/);assert.match(md,/не сертифікат/);assert.match(md,/3\/3/);assert.match(md,/Відкриті відповіді потребують/);
});

test('real UI boots offline, saves inputs and restores progress',()=>{
  const a=app();assert.equal(a.get('fatalError').hidden,true);assert.equal(a.get('courseWorkspace').hidden,false);
  a.input('prediction','Очікую втрати дрібних деталей.');a.ctx.AVSCourseApp.navigate('explore');
  assert.equal(a.state().explored.includes(0),true);assert.equal(a.get('panel-explore').hidden,false);
  const again=app({saved:a.saved});assert.equal(again.state().prediction,a.state().prediction);assert.equal(again.state().current_section,'explore');
});

test('real UI displays six stages and the checkpoint table uses separate sample and train metrics',()=>{
  const a=app();a.ctx.AVSCourseApp.navigate('explore');
  const stages=a.get('stageTabs').children;assert.equal(stages.length,6);for(const b of stages)b.onclick();assert.equal(a.state().explored.length,6);
  stages[4].onclick();a.get('checkpointSlider').value='4';a.get('checkpointSlider').oninput();
  const values=a.get('dataRows').children.map(r=>r.children.map(c=>c.textContent));
  assert.equal(values[0][1],'450');assert.match(values[1][0],/зразка/);assert.match(values[2][0],/навчальної вибірки/);
  assert.notEqual(values[1][1],values[2][1]);
});

test('real UI invalidates feedback after ordinary and overlong numeric edits',()=>{
  const a=app();a.input('practiceAnswer','0.015625');a.get('checkPractice').onclick();assert.equal(a.get('practiceFeedback').hidden,false);assert.equal(a.results().practice.correct,true);
  const savedBefore=a.saved.getItem(core.key(lesson));
  a.input('practiceAnswer','1'.repeat(65));assert.equal(a.get('practiceFeedback').hidden,true);assert.equal(a.results().practice,null);assert.equal(a.saved.getItem(core.key(lesson)),savedBefore);
  a.get('exportJSON').onclick();assert.equal(a.downloads.length,0);
  const event={preventDefault(){this.blocked=true;}};a.events.get('beforeunload')(event);assert.equal(event.blocked,true);
  a.input('practiceAnswer','0.1');assert.equal(a.results().practice,null);a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,false);
});

test('real UI malformed/oversized imports preserve state and reject size before reading',async()=>{
  const a=app();a.input('prediction','Залишити цю думку');let reads=0;
  a.get('progressFile').files=[{size:core.MAX_BYTES+1,text:async()=>{reads++;return '{}';}}];await a.get('progressFile').onchange();assert.equal(reads,0);assert.equal(a.prompts(),0);
  a.get('progressFile').files=[{size:12,text:async()=>'{broken'}];await a.get('progressFile').onchange();assert.equal(a.state().prediction,'Залишити цю думку');assert.equal(a.prompts(),0);
});

test('real UI cancelled replacement and scoped reset preserve intended data',async()=>{
  const saved=storage([['unrelated','keep']]);const a=app({saved,accept:false});a.input('prediction','Старий прогноз');const raw=JSON.stringify(answered());
  a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();assert.equal(a.state().prediction,'Старий прогноз');
  a.get('resetProgress').onclick();assert.equal(a.state().prediction,'Старий прогноз');
  const b=app({saved});b.get('resetProgress').onclick();assert.equal(b.state().prediction,'');assert.equal(saved.getItem('unrelated'),'keep');
});

test('real UI accepted import recalculates and treats HTML-like answers as text',async()=>{
  const a=app(),p=answered();p.prediction='<img src=x onerror=alert(1)>';p.quiz.answers.q1=lesson.questions[0].choices.find(c=>c.id!==lesson.questions[0].correct_choice).id;
  const raw=JSON.stringify(p);a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();
  assert.equal(a.results().quiz.correct,2);assert.equal(a.get('previousPrediction').textContent,p.prediction);assert.equal(a.get('previousPrediction').children.length,0);
});

test('real UI keeps usable lesson with unavailable storage and warns on failed persistence',()=>{
  const a=app({blockedStorage:true});assert.equal(a.get('fatalError').hidden,true);a.input('prediction','Працює без сховища');assert.equal(a.state().prediction,'Працює без сховища');assert.equal(a.get('saveStatus').dataset.kind,'warning');
  const event={preventDefault(){this.blocked=true;}};a.events.get('beforeunload')(event);assert.equal(event.blocked,true);
});

test('bad experiment data fails visibly instead of displaying invented values',()=>{
  const a=app({brokenData:true});assert.equal(a.get('fatalError').hidden,false);assert.equal(a.get('courseWorkspace').hidden,true);assert.equal(a.ctx.AVSCourseApp,undefined);
});

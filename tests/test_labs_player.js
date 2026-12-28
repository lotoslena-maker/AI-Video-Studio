'use strict';
// Execute the actual modules with a strict DOM stand-in. This is not a browser test.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {test}=require('node:test');
const ROOT=path.resolve(__dirname,'..'),core=require('../docs/learn/course-core.js'),math=require('../docs/learn/labs/labs-core.js');
const bundle=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/labs/lessons.json'),'utf8'));
const clone=x=>JSON.parse(JSON.stringify(x));
const entry=id=>bundle.lessons.find(item=>item.course_id===id);
function storage(){const data=new Map();return {data,getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)};}
function answered(item){const l=item.lesson,p=core.blank(l);p.prediction='Початкове пояснення';p.explored=[0,1,2,3,4,5];p.practice={answer:String(l.practice.expected_value),checked:true};p.quiz={answers:Object.fromEntries(l.questions.map(q=>[q.id,q.correct_choice])),checked:true};p.reflection='Висновок із межами застосування';return p;}
function app({id='rnn_sequence',search,defaultId,save=storage(),blocked=false,accept=true,data=bundle}={}){
  const nodes=new Map(),events=new Map(),downloads=[];let prompts=0,network=0;
  class Element{
    constructor(tag){this.tag=tag;this.children=[];this.style={};this.dataset={};this.attrs={};this.hidden=false;this.value='';this.textContent='';this.files=[];this.disabled=false;}
    set id(v){this._id=v;nodes.set(v,this);}get id(){return this._id;}
    append(...items){this.children.push(...items);}replaceChildren(...items){this.children=[...items];}
    setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}
    querySelector(q){return q==='.step-done'?this.children.find(c=>c.className==='step-done')||null:null;}
    focus(){this.focused=true;}click(){this.onclick?.();}remove(){this.removed=true;}
  }
  const html=fs.readFileSync(path.join(ROOT,'docs/learn/labs/index.html'),'utf8');
  for(const match of html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\bid="([^"]+)"[^>]*>/g)){assert.ok(!nodes.has(match[2]),'Duplicate markup id '+match[2]);const n=new Element(match[1]);n.id=match[2];n.hidden=/\shidden(?:\s|>)/.test(match[0]);}
  const get=id=>{if(!nodes.has(id))throw Error('Missing actual DOM id: '+id);return nodes.get(id);};
  for(const section of core.SECTIONS){const done=new Element('span');done.className='step-done';get('nav-'+section).append(done);}
  const window={location:{search:search??'?lesson='+id},addEventListener:(event,fn)=>events.set(event,fn)};
  Object.defineProperty(window,'localStorage',{get(){if(blocked)throw Error('Storage denied');return save;}});
  const ctx=vm.createContext({AVSCourseCore:core,AVSLabsCore:math,AVSLabsData:clone(data),AVSLabsDefaultLesson:defaultId,window,console,Blob,TextEncoder,Uint8Array,URLSearchParams,
    document:{body:new Element('body'),getElementById:get,createElement:tag=>new Element(tag),title:''},
    URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:test';},revokeObjectURL:()=>{}},setTimeout:fn=>fn(),confirm:()=>{prompts++;return accept;},fetch:()=>{network++;throw Error('No network permitted');}});
  vm.runInContext(fs.readFileSync(path.join(ROOT,'docs/learn/labs/labs-ui.js'),'utf8'),ctx,{filename:'labs-ui.js'});
  const input=(id,value)=>{get(id).value=value;get(id).oninput();};
  return {ctx,get,input,save,events,downloads,prompts:()=>prompts,network:()=>network,state:()=>ctx.AVSLabsApp?.getProgress(),results:()=>ctx.AVSLabsApp?.getResults()};
}

test('all eight lesson contracts and independent practice answers are coherent',()=>{
  assert.equal(math.validateBundle(bundle,core),bundle);
  const answers={rnn_sequence:1.25,transformer_attention:4,llm_limits:0.5,rag_evidence:2/3,mcp_tools:60,agent_control:2,rl_feedback:6.5,dqn_target:4};
  for(const item of bundle.lessons){assert.equal(item.lesson.practice.expected_value,answers[item.course_id]);assert.equal(math.calculatePractice(item.lesson.practice),answers[item.course_id]);}
  for(const mutate of [b=>b.lessons[0].lesson.practice.expected_value++,b=>b.lessons[0].lesson.practice.calculator='mean',b=>b.lessons[1].course_id=b.lessons[0].course_id,b=>b.lessons[0].demo.kind='dqn']){const b=clone(bundle);mutate(b);assert.throws(()=>math.validateBundle(b,core));}
});

test('routes reject unknown and duplicate lesson parameters; explicit query wins over portable default',()=>{
  assert.equal(math.selectLesson(bundle,'').course_id,'rnn_sequence');
  assert.equal(math.selectLesson(bundle,'','dqn_target').course_id,'dqn_target');
  assert.equal(math.selectLesson(bundle,'?lesson=llm_limits','dqn_target').course_id,'llm_limits');
  for(const search of ['?lesson=missing','?lesson=__proto__','?lesson=constructor','?lesson=','?lesson=mcp_tools&lesson=rnn_sequence'])assert.throws(()=>math.selectLesson(bundle,search));
});

test('edited valid authored defaults drive the experiment instead of being silently replaced',()=>{
  const rnn=clone(entry('rnn_sequence').demo);rnn.parameters.sequence[3]=2;
  assert.equal(math.optionsFor(rnn).initial,'2');assert.equal(math.runDemo(rnn).result.final,2.625);
  const attention=clone(entry('transformer_attention').demo);attention.parameters.query=[2,0];
  assert.equal(math.optionsFor(attention).options[0].label,'[2, 0]');assert.deepEqual(math.runDemo(attention).result.raw,[2,0,2]);
  const rl=clone(entry('rl_feedback').demo);rl.parameters.gamma=.5;
  assert.equal(math.optionsFor(rl).initial,'0.5');assert.equal(math.runDemo(rl).result.tied,true);
  const dqn=clone(entry('dqn_target').demo);dqn.parameters.terminal=true;
  assert.equal(math.optionsFor(dqn).initial,'true');assert.equal(math.runDemo(dqn).result.target,1);
  const rag=clone(entry('rag_evidence').demo);rag.parameters.query_tokens=['відео'];
  assert.equal(math.optionsFor(rag).options[0].label,'відео');assert.deepEqual(math.runDemo(rag).result.retrieved,['B']);
  const agent=clone(entry('agent_control').demo);agent.parameters.outcomes=['success'];
  assert.equal(math.optionsFor(agent).options[0].label,'Заданий сценарій');assert.equal(math.runDemo(agent).result.attempts,1);
  rnn.parameters.sequence[3]=7;assert.throws(()=>math.optionsFor(rnn));
  rl.parameters.gamma=.7;assert.throws(()=>math.runDemo(rl));
});

test('RNN uses timesteps one to four and carries prior state; changing final input affects final state',()=>{
  const d=entry('rnn_sequence').demo,a=math.runDemo(d,'1'),b=math.runDemo(d,'0');
  assert.deepEqual(a.result.states,[1,.5,1.25,1.625]);assert.deepEqual(a.rows.map(r=>r[0]),[1,2,3,4]);assert.equal(b.result.final,.625);assert.deepEqual(b.result.states.slice(0,3),a.result.states.slice(0,3));
});

test('attention applies scaled dot products and a normalized weighted value mixture',()=>{
  const output=math.runDemo(entry('transformer_attention').demo,'q0').result;
  assert.deepEqual(output.raw,[1,0,1]);assert.equal(output.scaled[0],1/Math.sqrt(2));
  assert.ok(Math.abs(output.weights.reduce((a,b)=>a+b,0)-1)<1e-14);assert.equal(output.weights[0],output.weights[2]);
  assert.ok(Math.abs(output.output[0]-(1-output.weights[1]))<1e-14);
  const flipped=math.runDemo(entry('transformer_attention').demo,'q1').result;assert.deepEqual(flipped.raw,[0,1,1]);
});

test('softmax is numerically stable, shift invariant and temperature controls concentration',()=>{
  const a=math.softmax([2,1,0]),b=math.softmax([1002,1001,1000]);a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-14));assert.deepEqual(math.softmax([1000,1000]),[.5,.5]);
  assert.ok(math.softmax([2,1,0],.5)[0]>math.softmax([2,1,0],2)[0]);
  for(const bad of [0,-1,NaN,Infinity,true])assert.throws(()=>math.softmax([2,1],bad));
});

test('RAG returns source text only for actual matches and abstains for the missing query',()=>{
  const demo=entry('rag_evidence').demo,video=math.runDemo(demo,'video').result,none=math.runDemo(demo,'missing').result;
  assert.deepEqual(video.retrieved,['B']);assert.match(video.answer,/Синтетичний анонс/);assert.equal(none.abstained,true);assert.deepEqual(none.retrieved,[]);assert.match(none.answer,/Відповідь не сформовано/);
  assert.equal(math.coverage(['a','a','b'],['a']),.5);
});

test('MCP exercise returns validated local results and rejects unknown group before calculation',()=>{
  const demo=entry('mcp_tools').demo,a=math.runDemo(demo,'A').result,b=math.runDemo(demo,'B').result,unknown=math.runDemo(demo,'unknown').result;
  assert.equal(a.mean,60);assert.equal(a.count,3);assert.equal(b.mean,50);assert.equal(unknown.valid,false);assert.equal(unknown.mean,undefined);assert.equal(unknown.response.error.code,-32602);
  assert.equal(a.response.result.structuredContent.mean,60);for(const bad of ['__proto__','constructor',{},null])assert.throws(()=>math.runDemo(demo,bad));
});

test('agent stops on success or exactly at the budget and never performs an extra attempt',()=>{
  const demo=entry('agent_control').demo,a=math.runDemo(demo,'success'),b=math.runDemo(demo,'retry'),c=math.runDemo(demo,'exhausted');
  assert.equal(a.result.attempts,1);assert.equal(b.result.attempts,2);assert.equal(b.result.success,true);assert.equal(c.result.attempts,3);assert.equal(c.rows.length,3);assert.equal(c.result.success,false);assert.equal(c.result.remaining,0);
});

test('RL comparison reports the genuine tie at gamma one half',()=>{
  const demo=entry('rl_feedback').demo,a=math.runDemo(demo,'0.5').result,b=math.runDemo(demo,'0.9').result;
  assert.deepEqual(a.scores,[2,2]);assert.equal(a.tied,true);assert.deepEqual(a.best,['Ліворуч','Праворуч']);assert.deepEqual(b.scores,[3.6,2.8]);assert.deepEqual(b.best,['Ліворуч']);
});

test('DQN terminal flag removes bootstrapping while the nonterminal target uses max next Q',()=>{
  const d=entry('dqn_target').demo,a=math.runDemo(d,'false').result,b=math.runDemo(d,'true').result;
  assert.equal(a.target,3.7);assert.ok(Math.abs(a.loss-2.89)<1e-12);assert.equal(b.target,1);assert.equal(b.bootstrap,0);assert.equal(b.loss,1);
  const malformed=clone(d);malformed.parameters.terminal='false';assert.throws(()=>math.validateDemo(malformed));
});

for(const item of bundle.lessons)test('real local UI for '+item.course_id+' boots, recomputes controls and completes independent practice',()=>{
  const a=app({id:item.course_id});assert.equal(a.get('fatalError').hidden,true,a.get('fatalError').textContent);assert.equal(a.ctx.AVSLabsApp.getLessonId(),item.lesson.id);
  a.ctx.AVSLabsApp.navigate('explore');for(const button of a.get('stageTabs').children)button.onclick();assert.equal(a.state().explored.length,6);
  for(const choice of math.optionsFor(item.demo).options){a.get('demoOption').value=choice.value;a.get('demoOption').onchange();assert.deepEqual(clone(a.ctx.AVSLabsApp.getExperiment().result),math.runDemo(item.demo,choice.value).result);}
  assert.ok(a.get('demoRows').children.length>0);assert.ok(a.get('traceDetail').textContent.length>0);
  a.input('practiceAnswer',String(item.lesson.practice.expected_value).replace('.',','));a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,true);assert.equal(a.network(),0);
});

test('portable default initializes the desired lesson and an explicit unknown route fails visibly',()=>{
  const a=app({search:'',defaultId:'dqn_target'});assert.equal(a.ctx.AVSLabsApp.getLessonId(),'dqn-foundations');
  const b=app({search:'?lesson=missing',defaultId:'dqn_target'});assert.equal(b.get('fatalError').hidden,false);assert.equal(b.get('courseWorkspace').hidden,true);assert.equal(b.ctx.AVSLabsApp,undefined);
});

test('lesson chooser and previous/next links stay inside known lab routes',()=>{
  const a=app({id:'transformer_attention'});assert.equal(a.get('previousLessonLink').href,'?lesson=rnn_sequence');assert.equal(a.get('nextLessonLink').href,'?lesson=llm_limits');
  a.get('lessonSelector').value='mcp_tools';a.get('lessonSelector').onchange();assert.equal(a.ctx.window.location.search,'?lesson=mcp_tools');
  a.get('lessonSelector').value='__proto__';a.get('lessonSelector').onchange();assert.equal(a.ctx.window.location.search,'?lesson=mcp_tools');
});

test('valid and overlong practice edits both invalidate old feedback while preserving last good storage',()=>{
  const a=app(),l=entry('rnn_sequence').lesson;a.input('practiceAnswer','1.25');a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,true);
  const good=a.save.getItem(core.key(l));a.input('practiceAnswer','9'.repeat(65));assert.equal(a.results().practice,null);assert.equal(a.get('practiceFeedback').hidden,true);assert.equal(a.save.getItem(core.key(l)),good);
  a.get('exportJSON').onclick();assert.equal(a.downloads.length,0);const e={preventDefault(){this.blocked=true;}};a.events.get('beforeunload')(e);assert.equal(e.blocked,true);
  a.input('practiceAnswer','2');a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,false);
});

test('quiz edits invalidate correctness and activity attempts remain distinct from correct answers',()=>{
  const item=entry('rl_feedback'),a=app({id:item.course_id});
  for(const q of item.lesson.questions)a.get('quiz-'+q.id+'-'+q.correct_choice).onchange();a.get('checkQuiz').onclick();assert.equal(a.results().quiz.correct,3);
  const q=item.lesson.questions[0],wrong=q.choices.find(c=>c.id!==q.correct_choice);a.get('quiz-'+q.id+'-'+wrong.id).onchange();assert.equal(a.results().quiz,null);a.get('checkQuiz').onclick();assert.equal(a.results().quiz.correct,2);
  const p=answered(item);p.practice.answer='0';p.quiz.answers[q.id]=wrong.id;const r=core.results(p,item.lesson);assert.equal(r.completed,5);assert.equal(r.practice.correct,false);
});

test('progress remains isolated across all ten lessons and forged scores cannot be imported',()=>{
  const save=storage(),sessions=bundle.lessons.map(item=>core.session(item.lesson,{storage:save}));sessions.forEach((s,i)=>s.dispatch({type:'prediction',value:'Урок '+i}));
  assert.equal(save.data.size,8);sessions[0].reset();assert.equal(save.data.size,7);assert.equal(sessions[1].get().prediction,'Урок 1');
  for(const other of bundle.lessons.slice(1))assert.throws(()=>core.parse(JSON.stringify(answered(bundle.lessons[0])),other.lesson));
  const p=answered(bundle.lessons[0]);p.score=100;assert.throws(()=>core.normalize(p,bundle.lessons[0].lesson));
  const ae=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/lesson-data.json'),'utf8')),cnn=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/cnn/lesson-data.json'),'utf8'));
  for(const old of [ae,cnn])assert.throws(()=>core.parse(JSON.stringify(answered(bundle.lessons[0])),old));
  assert.throws(()=>core.numberAnswer('-1',ae));assert.throws(()=>core.numberAnswer('1001',cnn));assert.equal(core.numberAnswer('−4',bundle.lessons[0].lesson),-4);
});

test('JSON and Markdown exports preserve answers and restore from the correct lesson only',async()=>{
  const a=app({id:'mcp_tools'});a.input('prediction','<script>лише текст</script>');a.input('practiceAnswer','60');a.get('checkPractice').onclick();a.get('exportJSON').onclick();
  const text=await a.downloads[0].text(),l=entry('mcp_tools').lesson,p=core.parse(text,l);assert.equal(p.prediction,'<script>лише текст</script>');assert.equal(core.results(p,l).practice.correct,true);
  const b=app({id:'mcp_tools',save:a.save});assert.equal(b.state().prediction,p.prediction);b.get('exportMD').onclick();const md=await b.downloads[0].text();assert.match(md,/Зовнішні моделі, сервери й агенти не запускались/);assert.match(md,/<script>лише текст/);
  b.get('exportDemo').onclick();assert.deepEqual(JSON.parse(await b.downloads[1].text()),entry('mcp_tools').demo);
});

test('invalid and oversized imports preserve current answers before any confirmation',async()=>{
  const a=app();a.input('prediction','Зберегти мою роботу');let reads=0;a.get('progressFile').files=[{size:core.MAX_BYTES+1,text:async()=>{reads++;return '{}';}}];await a.get('progressFile').onchange();assert.equal(reads,0);
  for(const raw of ['{broken',JSON.stringify(answered(entry('llm_limits'))),JSON.stringify({...answered(entry('rnn_sequence')),score:100})]){a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();}
  assert.equal(a.state().prediction,'Зберегти мою роботу');assert.equal(a.prompts(),0);
});

test('asynchronous import asks after reading and cancellation keeps intervening edits',async()=>{
  const a=app({accept:false});a.input('prediction','До читання');let resolve;const pendingText=new Promise(r=>{resolve=r;}),raw=JSON.stringify(answered(entry('rnn_sequence')));
  a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:()=>pendingText}];const pending=a.get('progressFile').onchange();assert.equal(a.prompts(),0);a.input('prediction','Нове під час читання');resolve(raw);await pending;assert.equal(a.prompts(),1);assert.equal(a.state().prediction,'Нове під час читання');
});

test('accepted import recomputes results and resets only the temporary experiment option',async()=>{
  const a=app();a.get('demoOption').value='2';a.get('demoOption').onchange();const p=answered(entry('rnn_sequence'));p.prediction='<img onerror=example>';const raw=JSON.stringify(p);
  a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();assert.equal(a.results().completed,5);assert.equal(a.results().practice.correct,true);assert.equal(a.ctx.AVSLabsApp.getExperiment().result.final,1.625);assert.equal(a.get('prediction').value,p.prediction);
});

test('unavailable or corrupt storage does not crash and scoped reset retains another lesson',()=>{
  const a=app({blocked:true});assert.ok(a.ctx.AVSLabsApp);a.input('prediction','У пам’яті');assert.match(a.get('saveStatus').textContent,/пам’яті/);const event={preventDefault(){this.prevented=true;}};a.events.get('beforeunload')(event);assert.equal(event.prevented,true);
  const save=storage(),l=entry('rnn_sequence').lesson;save.setItem(core.key(l),'bad');const b=app({save});assert.ok(b.ctx.AVSLabsApp);assert.equal(save.getItem(core.key(l)),'bad');save.setItem(core.key(entry('llm_limits').lesson),JSON.stringify(answered(entry('llm_limits'))));b.get('resetProgress').onclick();assert.equal(save.getItem(core.key(l)),null);assert.notEqual(save.getItem(core.key(entry('llm_limits').lesson)),null);
});

test('incoherent lesson math fails visibly before displaying an invented answer',()=>{
  const broken=clone(bundle);broken.lessons[0].lesson.practice.expected_value=900;const a=app({data:broken});assert.equal(a.get('fatalError').hidden,false);assert.equal(a.get('courseWorkspace').hidden,true);assert.equal(a.ctx.AVSLabsApp,undefined);
});

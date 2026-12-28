'use strict';
// Runs the real course modules in Node. The DOM/canvas stand-ins are not a browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const ROOT=path.resolve(__dirname,'..');
const core=require('../docs/learn/course-core.js');
const math=require('../docs/learn/cnn/cnn-core.js');
const lesson=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/cnn/lesson-data.json'),'utf8'));
const demo=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/cnn/demo-data.json'),'utf8'));
const clone=v=>JSON.parse(JSON.stringify(v));
function storage(initial){const values=new Map(initial||[]);return {values,getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};}
function answered(){let p=core.blank(lesson);p.prediction='Очікую часткової втрати деталей.';p.explored=[0,1,2,3,4,5];p.practice={answer:'−3',checked:true};p.quiz={answers:Object.fromEntries(lesson.questions.map(q=>[q.id,q.correct_choice])),checked:true};p.reflection='Для ширшого висновку потрібна незалежна вибірка.';return p;}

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
  const html=fs.readFileSync(path.join(ROOT,'docs/learn/cnn/index.html'),'utf8');
  for(const m of html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)){get(m[1]).hidden=/\shidden(?:\s|>)/.test(m[0]);}
  for(const s of core.SECTIONS){const e=new Element('span');e.className='step-done';get('nav-'+s).append(e);}
  const window={addEventListener:(name,fn)=>events.set(name,fn)};
  Object.defineProperty(window,'localStorage',{get(){if(blockedStorage)throw Error('Denied');return saved;}});
  const data={lesson:clone(lesson),demo:clone(demo)};if(brokenData)data.demo.expected.convolution[0][0]=50;
  const ctx=vm.createContext({AVSCourseCore:core,AVSCNNCore:math,AVSCNNData:data,console,window,Blob,TextEncoder,Uint8Array,
    document:{body:new Element('body'),getElementById:get,createElement:tag=>new Element(tag),title:'',baseURI:'https://fixture.invalid/docs/learn/index.html'},
    URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:fixture';},revokeObjectURL:()=>{}},
    setTimeout:fn=>fn(),confirm:()=>{prompts++;return accept;}
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT,'docs/learn/cnn/cnn-ui.js'),'utf8'),ctx,{filename:'cnn-ui.js'});
  function input(id,value){get(id).value=value;get(id).oninput();}
  return {ctx,get,created,events,downloads,saved,input,prompts:()=>prompts,state:()=>ctx.AVSCNNApp?.getProgress(),results:()=>ctx.AVSCNNApp?.getResults()};
}

test('authored CNN example and fixed exercise agree with independent arithmetic',()=>{
  assert.equal(core.validateLesson(lesson),lesson);assert.equal(math.validateDemo(demo),demo);
  const result=math.convolve(demo.input,demo.kernel);
  assert.deepEqual(result.output,[[3,1,-3],[3,0,-3],[3,-1,-3]]);
  assert.deepEqual(math.relu(result.output),[[3,1,0],[3,0,0],[3,0,0]]);
  assert.deepEqual(math.pool(math.relu(result.output)).output,[[3,1],[3,0]]);
  assert.deepEqual(result.windows[2].patch,lesson.practice.patch);assert.equal(result.windows[2].sum,-3);
  const bad=clone(lesson);bad.practice.expected_value=3;assert.throws(()=>core.validateLesson(bad));
  const wrong=clone(demo);wrong.expected.pool[0][1]=2;assert.throws(()=>math.validateDemo(wrong));
});

test('stride/padding uses floor shape and true cross-correlation without flipping',()=>{
  for(const stride of [1,2])for(const padding of [0,1]){
    const n=Math.floor((5+2*padding-3)/stride)+1,result=math.convolve(demo.input,demo.kernel,{stride,padding,bias:0});assert.deepEqual(result.shape,[n,n]);assert.equal(result.windows.length,n*n);
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){
      let expected=0;for(let i=0;i<3;i++)for(let j=0;j<3;j++){const ir=r*stride+i-padding,ic=c*stride+j-padding;expected+=(demo.input[ir]?.[ic]??0)*demo.kernel[i][j];}
      assert.equal(result.output[r][c],expected);assert.equal(result.windows[r*n+c].sum,expected);
    }
  }
  assert.equal(math.convolve([[1,2],[3,4]],[[1,2],[3,4]]).output[0][0],30);
  assert.equal(math.convolve([[1,2],[3,4]],[[4,3],[2,1]]).output[0][0],20);
});

test('pooling omits incomplete windows, supports negatives and rejects invalid shapes',()=>{
  assert.deepEqual(math.pool([[1,4,9],[8,2,7],[3,5,6]],{size:2,stride:2}).output,[[8]]);
  assert.deepEqual(math.pool([[-4,-2],[-3,-1]]).output,[[-1]]);
  assert.throws(()=>math.pool([[1]],{size:2,stride:1}));
  for(const options of [{stride:0},{stride:1.5},{padding:-1},{padding:Infinity},{bias:NaN},{typo:1}])assert.throws(()=>math.convolve(demo.input,demo.kernel,options));
  for(const invalid of [[],[[1],[2,3]],[[Infinity]],[[true]],[["1"]]])assert.throws(()=>math.convolve(invalid,[[1]]));
});

test('CNN signed decimals include Unicode minus while old AE parser stays unchanged',()=>{
  for(const text of ['-3','−3','-3,0',' -3.000 ','+3'])assert.equal(core.numberAnswer(text,lesson),text.includes('+')?3:-3);
  for(const text of ['','3-3','NaN','Infinity','1e3','1001','−1001','--3','3/2'])assert.throws(()=>core.numberAnswer(text,lesson));
  for(const text of ['-3','−3','+0.5','2'])assert.throws(()=>core.numberAnswer(text));
  assert.equal(core.numberAnswer('0,015625'),0.015625);
});

test('CNN and AE progress remain isolated and fake grades are never imported',()=>{
  const ae=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/learn/lesson-data.json'),'utf8')),saved=storage(),a=core.session(ae,{storage:saved}),c=core.session(lesson,{storage:saved});
  a.dispatch({type:'prediction',value:'Мій автоенкодер'});c.replace(answered());
  assert.equal(core.key(ae),'avs.lesson-progress.autoencoder-foundations.v1');assert.equal(core.key(lesson),'avs.lesson-progress.cnn-foundations.v1');
  assert.throws(()=>core.parse(JSON.stringify(a.get()),lesson));assert.throws(()=>core.parse(JSON.stringify(c.get()),ae));
  const bad=answered();bad.quiz.score=3;assert.throws(()=>core.normalize(bad,lesson));
  c.reset();assert.equal(a.get().prediction,'Мій автоенкодер');assert.equal(saved.getItem(core.key(ae))!==null,true);
});

test('completion measures attempted activities and edits invalidate correctness',()=>{
  const p=answered();p.practice.answer='-2';for(const q of lesson.questions)p.quiz.answers[q.id]=q.choices.find(c=>c.id!==q.correct_choice).id;
  const r=core.results(p,lesson);assert.equal(r.completed,5);assert.equal(r.practice.correct,false);assert.equal(r.quiz.correct,0);
  const next=core.update(answered(),{type:'practice_answer',value:'4'},lesson);assert.equal(core.results(next,lesson).practice,null);
});

test('CNN Markdown identifies arithmetic rather than claiming a recorded training run',()=>{
  const p=answered();p.prediction='<script>text</script>\n```';const md=core.markdown(p,lesson,new Date('2026-12-28T00:00:00Z'));
  assert.match(md,/навчання моделі немає/);assert.doesNotMatch(md,/зі збереженого синтетичного експерименту/);assert.match(md,/````text\n<script>/);
});

test('real CNN UI boots locally, visits six stages and shows numeric tables',()=>{
  const a=app();assert.equal(a.get('fatalError').hidden,true);assert.equal(a.get('courseWorkspace').hidden,false);assert.ok(a.ctx.AVSCNNApp);
  a.ctx.AVSCNNApp.navigate('explore');const buttons=a.get('stageTabs').children;assert.equal(buttons.length,6);for(const button of buttons)button.onclick();assert.equal(a.state().explored.length,6);
  assert.equal(a.get('poolView').hidden,false);assert.equal(a.get('convolutionMatrix').children[0].tag,'table');
  assert.match(a.get('poolEquation').textContent,/max\(3; 1; 3; 0\) = 3/);
});

test('real UI controls recompute four configurations and selected windows',()=>{
  const a=app();for(const stride of [1,2])for(const padding of [0,1]){a.get('strideSelect').value=String(stride);a.get('paddingSelect').value=String(padding);a.get('strideSelect').onchange();const expected=math.convolve(demo.input,demo.kernel,{stride,padding});assert.deepEqual(clone(a.ctx.AVSCNNApp.getExperiment().convolution.output),expected.output);}
  a.get('nextWindow').onclick();assert.equal(a.ctx.AVSCNNApp.getExperiment().index,1);a.get('previousWindow').onclick();assert.equal(a.ctx.AVSCNNApp.getExperiment().index,0);
  a.get('windowSelect').value='2';a.get('windowSelect').onchange();assert.equal(a.ctx.AVSCNNApp.getExperiment().index,2);
  a.get('strideSelect').value='0';a.get('strideSelect').onchange();assert.equal(a.ctx.AVSCNNApp.getExperiment().stride,2);assert.equal(a.get('strideSelect').value,'2');
});

test('fixed practice remains independent of experiment and accepts negative answer',()=>{
  const a=app();a.get('strideSelect').value='2';a.get('paddingSelect').value='1';a.get('strideSelect').onchange();a.input('practiceAnswer','−3');a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,true);assert.equal(a.get('practiceFeedback').hidden,false);
  a.input('practiceAnswer','3');assert.equal(a.results().practice,null);a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,false);
});

test('invalid overlong numeric input hides old correct result and blocks lossy export',()=>{
  const a=app();a.input('practiceAnswer','-3');a.get('checkPractice').onclick();const good=a.saved.getItem(core.key(lesson));
  a.input('practiceAnswer','3'.repeat(65));assert.equal(a.get('practiceFeedback').hidden,true);assert.equal(a.results().practice,null);assert.equal(a.saved.getItem(core.key(lesson)),good);
  a.get('exportJSON').onclick();assert.equal(a.downloads.length,0);const event={preventDefault(){this.blocked=true;}};a.events.get('beforeunload')(event);assert.equal(event.blocked,true);
  a.input('practiceAnswer','-3');a.get('checkPractice').onclick();assert.equal(a.results().practice.correct,true);
});

test('real UI quiz feedback recalculates after answer change',()=>{
  const a=app();for(const q of lesson.questions)a.get('quiz-'+q.id+'-'+q.correct_choice).onchange();a.get('checkQuiz').onclick();assert.equal(a.results().quiz.correct,3);
  const q=lesson.questions[0],wrong=q.choices.find(c=>c.id!==q.correct_choice);a.get('quiz-'+q.id+'-'+wrong.id).onchange();assert.equal(a.results().quiz,null);a.get('checkQuiz').onclick();assert.equal(a.results().quiz.correct,2);
});

test('real UI exports/restores progress and own data without a remote call',async()=>{
  const a=app();a.input('prediction','Очікую меншу карту.');a.input('practiceAnswer','-3');a.get('checkPractice').onclick();a.get('exportJSON').onclick();assert.equal(a.downloads.length,1);const raw=await a.downloads[0].text();const restored=core.parse(raw,lesson);assert.equal(restored.prediction,'Очікую меншу карту.');assert.equal(restored.practice.checked,true);
  const again=app({saved:a.saved});assert.equal(again.state().prediction,restored.prediction);again.get('exportDemo').onclick();assert.deepEqual(JSON.parse(await again.downloads[0].text()),demo);
});

test('invalid, foreign and oversized imports preserve state without confirmation',async()=>{
  const a=app();a.input('prediction','Зберегти');let reads=0;a.get('progressFile').files=[{size:core.MAX_BYTES+1,text:async()=>{reads++;return '{}';}}];await a.get('progressFile').onchange();assert.equal(reads,0);
  for(const raw of ['{broken',JSON.stringify({...answered(),lesson_id:'autoencoder-foundations'}),JSON.stringify({...answered(),score:100})]){a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();}
  assert.equal(a.state().prediction,'Зберегти');assert.equal(a.prompts(),0);
});

test('confirmation happens after async read and cancellation preserves intervening edits',async()=>{
  const a=app({accept:false});a.input('prediction','Початок');let resolve;const wait=new Promise(r=>{resolve=r;});const raw=JSON.stringify(answered());a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:()=>wait}];const pending=a.get('progressFile').onchange();assert.equal(a.prompts(),0);a.input('prediction','Нова думка під час читання');resolve(raw);await pending;assert.equal(a.prompts(),1);assert.equal(a.state().prediction,'Нова думка під час читання');
});

test('accepted import uses text-only answers, correct recomputation and baseline experiment',async()=>{
  const a=app(),p=answered();p.prediction='<img src=x onerror=alert(1)>';p.practice.answer='4';const raw=JSON.stringify(p);a.get('strideSelect').value='2';a.get('strideSelect').onchange();a.get('progressFile').files=[{size:Buffer.byteLength(raw),text:async()=>raw}];await a.get('progressFile').onchange();assert.equal(a.results().practice.correct,false);assert.equal(a.get('previousPrediction').textContent,p.prediction);assert.equal(a.get('previousPrediction').children.length,0);assert.equal(a.ctx.AVSCNNApp.getExperiment().stride,1);
});

test('blocked storage remains usable, corrupt storage is preserved and reset is scoped',()=>{
  const a=app({blockedStorage:true});assert.equal(a.get('fatalError').hidden,true);a.input('reflection','Працює у пам’яті');assert.equal(a.get('saveStatus').dataset.kind,'warning');const event={preventDefault(){this.blocked=true;}};a.events.get('beforeunload')(event);assert.equal(event.blocked,true);
  const saved=storage([[core.key(lesson),'{bad'],['avs.lesson-progress.autoencoder-foundations.v1','preserve']]),b=app({saved});assert.equal(saved.getItem(core.key(lesson)),'{bad');b.get('resetProgress').onclick();assert.equal(saved.getItem(core.key(lesson)),null);assert.equal(saved.getItem('avs.lesson-progress.autoencoder-foundations.v1'),'preserve');
});

test('incoherent demo fails visibly instead of displaying invented arithmetic',()=>{
  const a=app({brokenData:true});assert.equal(a.get('fatalError').hidden,false);assert.equal(a.get('courseWorkspace').hidden,true);assert.equal(a.ctx.AVSCNNApp,undefined);
});


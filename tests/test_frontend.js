'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const ROOT = path.resolve(__dirname, '..');
const project = require('../docs/project-validation.js');
const drafts = require('../docs/drafts.js');
const rules = require('../docs/project-rules.js');
const example = () => ({title:'Перевірка', scenes:[{title:'Вступ', narration:'Короткий текст.', seconds:8}]});

function memoryStorage(initial) {
  const values = new Map(initial || []);
  return {getItem:key=>values.has(key)?values.get(key):null, setItem:(key,value)=>values.set(key,String(value)), values};
}

function editor(storage = memoryStorage(), fetcher = async()=>{throw Error('Network disabled in tests');}) {
  const nodes = new Map(), events = new Map(), created = [];
  class Element {
    constructor(id) {
      this.id=id;this.value='';this.files=[];this.hidden=false;this.children=[];this.dataset={};this.style={};this.attributes={};this.textContent='';
      this.classes=new Set();this.classList={toggle:(name,value)=>value?this.classes.add(name):this.classes.delete(name)};
      created.push(this);
    }
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.children=children;}
    setAttribute(name,value){this.attributes[name]=String(value);}
    removeAttribute(name){delete this.attributes[name];}
    click(){if(this.onclick)this.onclick();}
    closest(selector){return get(selector==='.preview'?'previewContainer':'fieldContainer');}
    before(){}
    after(){}
    getComputedTextLength(){return Array.from(this.textContent).length*5;}
    getTotalLength(){return 100;}
    getPointAtLength(length){return {x:length,y:0};}
  }
  const get=id=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id);};
  get('quality').value='true';get('slug').value='autoencoder';
  let confirmations=0;
  const context=vm.createContext({
    AVSProject:project,AVSDrafts:drafts,AVS_RULES:rules,structuredClone,TextEncoder,TextDecoder,Uint8Array,console,
    URL,Blob,setTimeout,requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    Option:function(text,value){const node=new Element('option');node.textContent=text;node.value=value;return node;},
    document:{baseURI:'https://example.invalid/',hidden:false,getElementById:get,createElement:tag=>new Element(tag),createElementNS:(ns,tag)=>new Element(tag),querySelectorAll:()=>[],addEventListener:(name,fn)=>events.set(name,fn)},
    confirm:()=>{confirmations++;return true;},fetch:fetcher,navigator:{},
    window:{localStorage:storage,addEventListener:(name,fn)=>events.set(name,fn),matchMedia:()=>({matches:false})}
  });
  vm.runInContext(fs.readFileSync(path.join(ROOT,'docs/editor.js'),'utf8'),context,{filename:'editor.js'});
  return {get,events,storage,context,created,run:code=>vm.runInContext(code,context),confirmations:()=>confirmations};
}

test('generated browser rules exactly match JSON contract',()=>{
  assert.deepEqual(rules,JSON.parse(fs.readFileSync(path.join(ROOT,'docs/project-rules.json'),'utf8')));
});

test('all ten existing project scenarios remain valid in Preview',()=>{
  for(const name of ['ai_agents','autoencoder','cnn','dqn','llm','mcp','rag','reinforcement_learning','rnn','transformer']) {
    const value=JSON.parse(fs.readFileSync(path.join(ROOT,'projects',name,'script.json'),'utf8'));
    const parsed=project.normalize(value,{slug:name,preview:true});
    assert.equal(parsed.scenes.length,6);assert.equal(parsed.scenes.reduce((sum,s)=>sum+s.seconds,0),55);
  }
});

test('defaults only apply to missing fields; supplied types are strict',()=>{
  assert.deepEqual(project.normalize({title:'Тема',scenes:[{}]}).scenes[0],{title:'Тема',narration:'',seconds:8});
  for(const seconds of [true,'8',null,-2,0.01,Infinity,NaN]) {
    const value=example();value.scenes[0].seconds=seconds;assert.throws(()=>project.normalize(value));
  }
  for(const changes of [{title:12},{narration:7},{caption:false},{diagram:null},{image:3},{audio:[]}]) {
    const value=example();Object.assign(value.scenes[0],changes);assert.throws(()=>project.normalize(value));
  }
  for(const schema_version of [true,2,'1',null]) assert.throws(()=>project.normalize({...example(),schema_version}));
  assert.equal(project.normalize({...example(),schema_version:1}).schema_version,1);
});

test('JSON limits use Unicode codepoints and UTF8 bytes; metadata is preserved',()=>{
  const value=example();value.scenes[0].narration='😀'.repeat(500);assert.equal(project.normalize(value).scenes[0].narration,value.scenes[0].narration);
  value.scenes[0].narration+='😀';assert.throws(()=>project.normalize(value));
  const good=example();good.course={id:'course_a',outcome:'Пояснити механізм'};
  assert.deepEqual(project.normalize(good).course,good.course);
  assert.throws(()=>project.normalize({...example(),extra:'x'.repeat(rules.max_json_bytes)}));
  assert.throws(()=>project.normalize({...example(),extra:NaN}));
  assert.throws(()=>project.parse(' '.repeat(rules.max_json_bytes+1)));
});

test('lone Unicode surrogates in values and keys are rejected, valid pairs preserved',()=>{
  const invalid=[
    {...example(),title:'x\uD800'},
    {...example(),extra:{nested:['\uDC00']}},
    {...example(),extra:{['key\uDFFF']:'value'}},
    {...example(),extra:{nested:{bad:'\uD800A'}}}
  ];
  for(const value of invalid)assert.throws(()=>project.parse(JSON.stringify(value)),/Unicode/);
  const good={...example(),title:'Тема 😀',extra:{'🔎':'Пара \uD83D\uDE00'}};
  assert.deepEqual(project.parse(JSON.stringify(good)),good);
});

test('relative paths, music settings and execution budgets are validated',()=>{
  for(const image of ['../private.png','/absolute.png','C:\\image.png','https://example.invalid/a.png','a//b.png','a/./b.png']) {
    const value=example();value.scenes[0].image=image;assert.throws(()=>project.normalize(value));
  }
  const value=example();value.scenes[0].image='images/схема.png';assert.equal(project.normalize(value).scenes[0].image,value.scenes[0].image);
  for(const volume of [true,-1,2,NaN,'0.2'])assert.throws(()=>project.normalize({...example(),soundtrack:{style:'ambient',volume}}));
  assert.equal(project.normalize({...example(),soundtrack:{style:'ambient'}}).soundtrack.volume,.2);
  const longer={title:'Урок',scenes:[{title:'A',seconds:120},{title:'B',seconds:1}]};
  assert.doesNotThrow(()=>project.normalize(longer));assert.throws(()=>project.normalize(longer,{preview:true}));
  const tooLong={title:'Урок',scenes:Array.from({length:31},()=>({title:'A',seconds:120}))};assert.throws(()=>project.normalize(tooLong));
});

test('literal HTML and __proto__ metadata stay data',()=>{
  const value=JSON.parse('{"title":"<img src=x onerror=alert(1)>","scenes":[{"title":"A","narration":"<script>no execution</script>","seconds":8}],"__proto__":{"polluted":true}}');
  const output=project.normalize(value);assert.equal(output.title,value.title);assert.equal({}.polluted,undefined);assert.equal(Object.prototype.hasOwnProperty.call(output,'__proto__'),true);
});

test('storyboard requires a paired step, orphan steps rejected, project metadata preserved',()=>{
  for(const scene of [{storyboard:'autoencoder_demo'},{story_step:2},{storyboard:'autoencoder_demo',story_step:true},{storyboard:'unknown',story_step:1}]) {
    const value=example();Object.assign(value.scenes[0],scene);assert.throws(()=>project.normalize(value));
  }
  const value=example();value.storyboard={courseNote:'uninterpreted metadata'};value.scenes[0].storyboard='autoencoder_demo';value.scenes[0].story_step=2;
  const output=project.normalize(value);assert.equal(output.scenes[0].story_step,2);assert.deepEqual(output.storyboard,value.storyboard);
});

test('draft roundtrip preserves project, selection, slug and quality',()=>{
  const storage=memoryStorage(),draft=drafts.create({getStorage:()=>storage});
  const value={project:example(),slug:'my_lesson',quality:'false',selected:0};
  assert.equal(draft.save(value).saved,true);assert.equal(draft.hasUnsaved(),false);
  assert.deepEqual(drafts.create({getStorage:()=>storage}).load().value,value);
});

test('corrupt, unsupported, oversized and invalid drafts fail without deleting stored data',()=>{
  const cases=['{bad',JSON.stringify({version:999}),JSON.stringify({version:1,project:example(),slug:'../bad',quality:'true',selected:0}),'x'.repeat(rules.max_json_bytes+4097)];
  for(const raw of cases){const storage=memoryStorage([[drafts.key,raw]]);const result=drafts.create({getStorage:()=>storage}).load();assert.equal(result.status,'unavailable');assert.equal(storage.getItem(drafts.key),raw);}
});

test('quota and validation failures retain last saved draft and mark unsaved',()=>{
  const storage=memoryStorage(),messages=[],draft=drafts.create({getStorage:()=>storage,onStatus:(text,bad)=>messages.push({text,bad})});
  const value={project:example(),slug:'my_lesson',quality:'true',selected:0};assert.equal(draft.save(value).saved,true);
  const before=storage.getItem(drafts.key);storage.setItem=()=>{throw Error('QuotaExceededError');};
  value.project.title='Нова назва';assert.equal(draft.save(value).saved,false);assert.equal(draft.hasUnsaved(),true);assert.equal(messages.at(-1).bad,true);assert.equal(storage.getItem(drafts.key),before);
  value.project.title='';assert.equal(draft.save(value).saved,false);assert.equal(storage.getItem(drafts.key),before);
});

test('editor autosaves a changed title and reload restores it',()=>{
  const first=editor();first.get('title').value='Моя незавершена робота';first.get('title').oninput({target:first.get('title')});
  first.get('quality').value='false';first.get('quality').onchange();first.run('selected=2;syncEditor();display()');
  const restored=editor(first.storage);assert.equal(restored.get('title').value,'Моя незавершена робота');assert.equal(restored.get('quality').value,'false');assert.equal(restored.run('selected'),2);assert.match(restored.get('draftStatus').textContent,/відновлено/);
  const event={prevented:false,preventDefault(){this.prevented=true;}};restored.events.get('beforeunload')(event);assert.equal(event.prevented,false);
});

test('editor invalid import preserves state and rejects oversized file before reading',async()=>{
  const app=editor(),before=app.run('JSON.stringify(data)');let reads=0;
  app.get('file').files=[{size:50,text:async()=>{reads++;return JSON.stringify({title:'Bad',scenes:[{title:'A',seconds:-2}]});}}];
  await app.get('file').onchange();assert.equal(app.run('JSON.stringify(data)'),before);assert.equal(app.confirmations(),0);assert.match(app.get('status').textContent,/Попередній сценарій/);
  app.get('file').files=[{size:rules.max_json_bytes+1,text:async()=>{reads++;return '{}';}}];await app.get('file').onchange();assert.equal(reads,1);assert.equal(app.run('JSON.stringify(data)'),before);
});

test('editor rejected GitHub response preserves state',async()=>{
  const app=editor(memoryStorage(),async()=>({ok:true,headers:{get:()=>null},text:async()=>JSON.stringify({title:'Bad',scenes:[{title:'A',seconds:true}]})}));
  const before=app.run('JSON.stringify(data)');await app.get('load').onclick();assert.equal(app.run('JSON.stringify(data)'),before);assert.equal(app.get('load').disabled,false);assert.match(app.get('status').textContent,/Попередній сценарій/);assert.equal(app.confirmations(),0);
});

test('streamed GitHub JSON stops at byte budget before parsing',async()=>{
  let cancelled=false,released=false,read=false;
  const app=editor();app.context.response={headers:{get:()=>null},body:{getReader:()=>({read:async()=>{if(read)return {done:true};read=true;return {done:false,value:new Uint8Array(rules.max_json_bytes+1)};},cancel:async()=>{cancelled=true;},releaseLock:()=>{released=true;}})}};
  await assert.rejects(app.run('readResponseLimited(response)'),/завеликий/);assert.equal(cancelled,true);assert.equal(released,true);
});

test('caption edit preserves distinct narration and metadata; splitting is lossless',()=>{
  const app=editor();app.context.fixture={title:'Тема',course:{id:'course_a'},scenes:[{title:'Сцена',narration:'Докладний текст озвучення.',caption:'Короткі субтитри.',seconds:8,custom:{note:'keep'}}]};
  app.run("reset(fixture,'my_lesson')");app.get('caption').oninput({target:{value:'Уточнені субтитри.'}});
  const value=JSON.parse(app.run('payload()'));assert.equal(value.scenes[0].narration,'Докладний текст озвучення.');assert.equal(value.scenes[0].caption,'Уточнені субтитри.');assert.equal(value.scenes[0].custom.note,'keep');assert.equal(value.course.id,'course_a');
  app.run("reset(demo,'autoencoder')");const before=app.run('data.scenes[0].narration');app.get('separateNarration').onclick();assert.equal(app.run('data.scenes[0].caption'),before);assert.equal(app.run('data.scenes[0].narration'),before);assert.equal(app.get('narrationFields').hidden,false);
});

test('editor failed autosave warns before unload and corrupt storage does not block boot',()=>{
  const storage=memoryStorage(),app=editor(storage);storage.setItem=()=>{throw Error('QuotaExceededError');};app.get('title').oninput({target:{value:'Не втрачати'}});
  assert.equal(app.run('data.title'),'Не втрачати');assert.match(app.get('draftStatus').textContent,/незбережені/);
  const event={prevented:false,preventDefault(){this.prevented=true;}};app.events.get('beforeunload')(event);assert.equal(event.prevented,true);
  const corrupt=memoryStorage([[drafts.key,'{broken']]);const restarted=editor(corrupt);assert.equal(restarted.get('title').value,'Автоенкодер');assert.equal(corrupt.getItem(drafts.key),'{broken');assert.match(restarted.get('draftStatus').textContent,/Не вдалося/);
});

test('basic scene controls and readiness remain honest',()=>{
  const app=editor();assert.equal(app.run('libraryCatalog.length'),10);
  app.get('add').onclick();assert.equal(app.run('data.scenes.length'),7);assert.equal(app.get('total').textContent,63);
  app.get('remove').onclick();assert.equal(app.run('data.scenes.length'),6);assert.equal(app.get('total').textContent,55);
  app.get('checkProject').onclick();assert.match(app.get('validationStatus').textContent,/ще не перевірено/);assert.match(app.get('validateCommand').textContent,/--validate --preview/);
});

test('choosing a catalog diagram exits storyboard and restores animation controls',async()=>{
  const catalog=JSON.parse(fs.readFileSync(path.join(ROOT,'docs/diagrams.json'),'utf8'));
  const app=editor(memoryStorage(),async()=>({ok:true,json:async()=>catalog}));
  app.context.fixture={title:'Приклад',scenes:[{title:'Код',narration:'Текст',seconds:8,storyboard:'autoencoder_demo',story_step:2,custom:{note:'keep'}}]};
  app.run("reset(fixture,'autoencoder')");
  await app.run(fs.readFileSync(path.join(ROOT,'docs/science.js'),'utf8'));
  const tools=app.created.find(node=>node.innerHTML&&node.innerHTML.includes('id="scienceToggle"'));
  assert.equal(tools.hidden,true);assert.equal(app.get('scienceToggle').disabled,true);assert.equal(app.get('scienceRestart').disabled,true);
  assert.equal(app.get('previewContainer').classes.has('science-active'),true);
  app.get('scienceMode').value='cnn';app.get('scienceMode').onchange();
  const scene=JSON.parse(app.run('JSON.stringify(data.scenes[0])'));
  assert.equal(scene.diagram,'cnn');assert.equal('storyboard' in scene,false);assert.equal('story_step' in scene,false);assert.equal(scene.custom.note,'keep');
  assert.equal(tools.hidden,false);assert.equal(app.get('scienceToggle').disabled,false);assert.equal(app.get('scienceRestart').disabled,false);
  const unchanged={storyboard:'autoencoder_demo',story_step:1};assert.throws(()=>project.chooseDiagram(unchanged,'unknown'));assert.equal(unchanged.story_step,1);
});

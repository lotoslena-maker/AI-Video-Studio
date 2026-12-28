'use strict';
// Programmatic integration of the real preview module. This is not a browser test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const ROOT = path.resolve(__dirname, '..');
const project = require('../docs/project-validation.js');
const fixture = name => JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/data', name), 'utf8'));

async function preview({corrupt=false, unavailable=false, accept=true}={}) {
  const nodes = new Map(), created = [], texts = [];
  const drawing = new Proxy({fillText:(value)=>texts.push(String(value))}, {
    get:(target,key)=>key in target ? target[key] : ()=>{},
    set:(target,key,value)=>(target[key]=value,true)
  });
  class Element {
    constructor(tag) { this.tag=tag;this.children=[];this.style={};this.hidden=false;this.disabled=false;this.attributes={};this.value='';created.push(this); }
    set id(value) {this._id=value;nodes.set(value,this);}
    get id() {return this._id;}
    setAttribute(key,value){this.attributes[key]=String(value);}
    append(...items){this.children.push(...items);}
    after(...items){this.afterItems=items;}
    closest(){return frame;}
    getContext(){return drawing;}
  }
  const frame=new Element('preview');
  const get=id=>{if(!nodes.has(id)){const e=new Element(id);e.id=id;}return nodes.get(id);};
  let resets=0;
  const state={data:project.normalize({title:'Чинний урок',extra:{keep:true},scenes:[{title:'A',seconds:8,narration:'Текст'}]}), selected:0};
  const context=vm.createContext({
    ...state,window:{},console,URL,document:{baseURI:'https://fixture.invalid/docs/index.html',getElementById:get,createElement:tag=>new Element(tag)},
    display:()=>context.window.updateStoryboardPreview?.(),normalize:project.normalize,say:()=>{},confirm:()=>accept,
    reset:(value,slug)=>{resets++;context.data=value;context.selected=0;context.slug=slug;context.display();},
    fetch:async url=>{
      if(unavailable)throw Error('Fixture offline');
      const name=String(url).split('/').at(-1), data=fixture(name);
      if(corrupt&&name==='autoencoder-demo.json')data.sample_mse=10;
      return {ok:true,json:async()=>data};
    }
  });
  await vm.runInContext(fs.readFileSync(path.join(ROOT,'docs/storyboards.js'),'utf8'),context,{filename:'storyboards.js'});
  return {context,get,created,texts,resets:()=>resets,open:created.find(e=>e.textContent==='Відкрити приклад автоенкодера'),ordinary:created.find(e=>e.textContent==='Звичайна схема для цієї сцени')};
}

test('worked preview opens real six-scene data and shows the recorded checkpoint values',async()=>{
  const p=await preview();assert.equal(p.open.disabled,false);assert.equal(p.get('storyboardCanvas').hidden,true);
  p.open.onclick();assert.equal(p.resets(),1);assert.equal(p.context.slug,'autoencoder_worked');assert.equal(p.context.data.scenes.length,6);
  for(let step=0;step<6;step++) {
    p.context.selected=step;p.context.display();assert.equal(p.get('storyboardCanvas').hidden,false);
  }
  assert.ok(p.texts.includes('0.0111')); // sample MSE, not the training mean
  p.context.selected=4;p.context.display();assert.ok(p.texts.includes('Крок 900 із 900'));
  p.get('storyboardCheckpoint').value='0';p.get('storyboardCheckpoint').oninput();assert.ok(p.texts.includes('Крок 0 із 900'));
});

test('own image overrides storyboard; return to ordinary diagram preserves scene metadata',async()=>{
  const p=await preview();p.open.onclick();const scene=p.context.data.scenes[0];scene.extra={author:'Олена'};
  scene.image='images/example.png';p.context.display();assert.equal(p.get('storyboardCanvas').hidden,true);
  delete scene.image;p.context.display();assert.equal(p.get('storyboardCanvas').hidden,false);
  p.ordinary.onclick();assert.equal(scene.diagram,'autoencoder');assert.equal('storyboard' in scene,false);assert.equal('story_step' in scene,false);
  assert.equal(scene.extra.author,'Олена');assert.equal(p.get('storyboardCanvas').hidden,true);
});

test('cancelled replacement retains the current project',async()=>{
  const p=await preview({accept:false});p.open.onclick();assert.equal(p.resets(),0);assert.equal(p.context.data.title,'Чинний урок');
});

test('invalid recorded MSE disables the worked example without replacing current data',async()=>{
  const p=await preview({corrupt:true});assert.equal(p.open.disabled,true);assert.equal(p.resets(),0);assert.equal(p.context.data.extra.keep,true);
  assert.equal(p.get('storyboardCanvas').hidden,true);assert.match(p.get('storyboardInfo').textContent,/недоступний/);
});

test('failed asset loading leaves the ordinary editor state intact',async()=>{
  const p=await preview({unavailable:true});assert.equal(p.open.disabled,true);assert.equal(p.context.data.title,'Чинний урок');assert.equal(p.resets(),0);
  assert.equal(typeof p.context.display,'function');assert.equal(p.get('storyboardCanvas').hidden,true);
});

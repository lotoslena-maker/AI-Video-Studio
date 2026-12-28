'use strict';
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const production=require('../docs/production-core.js');
const ids=["autoencoder","cnn","rnn","transformer","llm","rag","mcp","ai_agents","reinforcement_learning","dqn","autoencoder_worked"];
const fixtures=ids.map(id=>[id,JSON.parse(fs.readFileSync(path.join(__dirname,'../projects',id,'script.json'),'utf8'))]);
(function registerTests(production,fixtures,run){
  const assert=(truth,msg)=>{if(!truth)throw Error(msg||"Assertion failed")};
  const eq=(a,b)=>assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify(a)+" != "+JSON.stringify(b));
  const throws=fn=>{let caught=false;try{fn()}catch(_){caught=true}assert(caught,"Expected rejection")};
  const base=(scenes)=>({title:"Тест",scenes});
  const build=(scenes,slug="autoencoder",preview=true)=>production.build(base(scenes),{slug,preview});
  for(const [slug,project] of fixtures)run("project "+slug+" preserves data and timeline",()=>{
    const before=JSON.stringify(project);const p=production.build(project,{slug,preview:true});
    eq(JSON.stringify(project),before);eq(p.rows.length,6);eq(p.totalFrames,1650);
    eq(p.rows[0].startFrame,0);eq(p.rows.at(-1).endFrame,p.totalFrames);
    for(let i=0;i<p.rows.length;i++){eq(production.sceneAt(p,p.rows[i].startFrame),i);eq(production.sceneAt(p,p.rows[i].endFrame-1),i);}
    eq(p.canExportSrt,true);assert(production.toSrt(p).includes(" --> "));
    if(slug==="autoencoder_worked")eq(p.repeatCount,0);
  });
  run("ties to even and fractional durations",()=>{
    eq([3.5,4.5,7.5,8.5].map(production.roundEven),[4,4,8,8]);
    const p=build([{seconds:.15},{seconds:.25}]);eq(p.rows.map(r=>r.frames),[4,8]);eq(p.totalFrames,12);eq(p.end,"00:00:00.400");
  });
  run("post-rounding budget rejects excess",()=>throws(()=>build([{seconds:40.0168},{seconds:39.9834},{seconds:39.9834}])));
  run("exact preview budget and Full HD",()=>{
    eq(build([{seconds:120}]).totalFrames,3600);throws(()=>build([{seconds:120},{seconds:.1}]));eq(build([{seconds:120},{seconds:.1}],"cnn",false).totalFrames,3603);
  });
  run("non-overlapping SRT uses captions, skips empty scenes, and flattens line breaks",()=>{
    const p=build([{seconds:.2,narration:"НЕ ВКЛЮЧАТИ",caption:"А\n\nБ"},{seconds:.2,caption:" "},{seconds:.2,narration:"В"}]);
    eq(production.toSrt(p),"1\n00:00:00,000 --> 00:00:00,200\nА Б\n\n2\n00:00:00,400 --> 00:00:00,600\nВ\n");
  });
  run("Unicode length and caption rate",()=>{
    const p=build([{seconds:1,caption:"🙂"+"а".repeat(15)}]);eq(p.rows[0].characters,16);eq(p.fastCount,1);
    eq(build([{seconds:1,caption:"а".repeat(15)}]).fastCount,0);
  });
  run("scene audio disables provisional SRT but not report",()=>{
    const p=build([{audio:"voice.wav",caption:"Текст",seconds:5}]);eq(p.canExportSrt,false);eq(p.hasSceneAudio,true);throws(()=>production.toSrt(p));eq(p.assets[0].path,"voice.wav");
  });
  run("empty captions prevent SRT",()=>{const p=build([{}]);eq(p.canExportSrt,false);throws(()=>production.toSrt(p));});
  run("visual precedence and repeated assets",()=>{
    const p=build([{image:"x.png",storyboard:"autoencoder_demo",story_step:0},{image:"x.png"},{storyboard:"autoencoder_demo",story_step:0},{storyboard:"autoencoder_demo",story_step:1},{diagram:"cnn"},{diagram:"cnn"},{diagram:"static"}]);
    eq(p.rows.map(r=>r.visual.kind),["image","image","storyboard","storyboard","diagram","diagram","static"]);eq(p.repeatCount,2);
    eq(p.assets,[{path:"x.png",uses:["Сцена 1: зображення","Сцена 2: зображення"]}]);
  });
  run("automatic diagram and static fallback",()=>{
    eq(build([{}],"cnn").rows[0].visual.key,"diagram:cnn");eq(build([{}],"new").rows[0].visual.key,"static");
  });
  run("file music precedence and generated music",()=>{
    const p=production.build({...base([{}]),music:"music.mp3",soundtrack:{style:"science",volume:.4}},{slug:"cnn"});
    eq(p.music.kind,"file");eq(p.assets[0].path,"music.mp3");assert(p.warnings.some(x=>x.includes("пріоритет")));
    const q=production.build({...base([{}]),soundtrack:{style:"science"}},{slug:"cnn"});eq(q.music.label,"Генератор: science · 20%");
  });
  run("invalid input, unknown scene and unsafe paths rejected",()=>{
    throws(()=>build([{seconds:NaN}]));throws(()=>build([{image:"../x.png"}]));throws(()=>build([{}],"a/b"));
    const p=build([{}]);throws(()=>production.sceneAt(p,p.totalFrames));throws(()=>production.sceneAt(p,-1));throws(()=>production.sceneAt(p,.5));throws(()=>production.stamp(-1));
  });
  run("hour rollover",()=>eq(production.stamp(108000),"01:00:00.000"));
})(production,fixtures,test);
(function testUI(source,production,run){
  run("DOM integration: select, scrub, download, invalid and restored state",()=>{
    const check=(v,m)=>{if(!v)throw Error(m||"DOM assertion")};
    const ids=["prodSeek","prodBar","prodRows","prodAssets","prodNotes","prodSummary","prodPosition","prodMusic","prodSrt","prodReport","prodSrtHint","prodStatus","slug","quality"];
    const nodes=new Map(),downloads=[];
    class Node {
      constructor(tag){this.tag=tag;this.children=[];this.style={};this.attributes={};this.value="0";this.textContent="";this.disabled=false;}
      set id(v){nodes.set(v,this);this._id=v;}
      get id(){return this._id;}
      setAttribute(k,v){this.attributes[k]=v;}
      removeAttribute(k){delete this.attributes[k];}
      replaceChildren(){this.children=[];}
      append(...v){this.children.push(...v);}
      focus(){this.focused=true;}
      remove(){}
      click(){downloads.push({name:this.download,url:this.href});}
    }
    for(const id of ids){const n=new Node("div");n.id=id;}
    const document={getElementById:id=>nodes.get(id),createElement:tag=>new Node(tag),body:new Node("body")};
    const window={};
    const blobs=[];
    const URL={createObjectURL:b=>{blobs.push(b);return "blob:"+blobs.length},revokeObjectURL:()=>{}};
    const Blob=class{constructor(parts){this.parts=parts}};
    const state={data:{title:"Тест",scenes:[{title:"A",caption:"abc",seconds:1},{title:"B",caption:"def",seconds:2}]},selected:0,sync:0,clear:0};
    nodes.get("slug").value="cnn";nodes.get("quality").value="true";
    const harness=new Function("document","window","AVSProduction","URL","Blob","setTimeout","state",
      "let data=state.data,selected=state.selected; function clearPicture(){state.clear++}function syncEditor(){state.sync++}function display(){state.selected=selected;window.updateProductionDesk()}"+source+
      "\nreturn {change(value){data=value;window.updateProductionDesk()},selected(){return selected}}");
    const api=harness(document,window,production,URL,Blob,fn=>fn(),state);
    check(nodes.get("prodRows").children.length===2,"rows");check(nodes.get("prodSeek").max==="89","max");
    nodes.get("prodBar").children[1].onclick();check(api.selected()===1&&state.sync===1&&state.clear===1,"segment selects existing editor");
    check(nodes.get("prodSeek").value==="30","boundary");
    nodes.get("prodSeek").value="45";nodes.get("prodSeek").oninput();check(nodes.get("prodPosition").textContent.includes("кадр 46 / 90"),"cursor");
    nodes.get("prodSrt").onclick();nodes.get("prodReport").onclick();check(downloads.length===2,"downloads");check(downloads[0].name==="cnn.planned.srt"&&downloads[1].name==="cnn.production-plan.json","file names");
    check(blobs[0].parts[0].includes("00:00:01,000 --> 00:00:03,000"),"SRT bytes");
    check(JSON.parse(blobs[1].parts[0]).totalFrames===90,"JSON bytes");
    api.change({title:"Тест",scenes:[{seconds:0}]});check(nodes.get("prodSrt").disabled&&nodes.get("prodReport").disabled&&nodes.get("prodRows").children.length===0,"clear stale exports");
    api.change(state.data);check(!nodes.get("prodSrt").disabled&&nodes.get("prodRows").children.length===2,"recover");
  });
})(fs.readFileSync(path.join(__dirname,'../docs/production-ui.js'),'utf8'),production,test);

/* Plan-only production timeline; no encoder or network requests. */
(function(root,factory){if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('./project-validation.js'));else root.AVSProduction=factory(root.AVSProject);})(typeof globalThis!=='undefined'?globalThis:this,function productionFactory(projects) {
  "use strict";
  const FPS=30, GUIDE_CPS=15;
  const stamp=(frame,comma=false)=>{
    if(!Number.isSafeInteger(frame)||frame<0)throw Error("Некоректний номер кадру.");
    let ms=Math.round(frame*1000/FPS);
    const h=Math.floor(ms/3600000);ms%=3600000;
    const m=Math.floor(ms/60000);ms%=60000;
    const s=Math.floor(ms/1000);ms%=1000;
    const pad=(v,n)=>String(v).padStart(n,"0");
    return pad(h,2)+":"+pad(m,2)+":"+pad(s,2)+(comma?",":".")+pad(ms,3);
  };
  // Python round() rounds a half to the even integer.
  const roundEven=n=>{const lo=Math.floor(n),frac=n-lo;return lo+(frac>0.5||(frac===0.5&&lo%2!==0)?1:0)};
  const cleanText=value=>value.replace(/[\s\u0000-\u001f\u007f]+/gu," ").trim();
  function visual(scene,slug) {
    if(scene.image)return {kind:"image",key:"image:"+scene.image,label:"Зображення: "+scene.image};
    if(scene.storyboard)return {kind:"storyboard",key:"storyboard:"+scene.storyboard+":"+scene.story_step,label:"Розкадрування: "+scene.storyboard+" · "+(scene.story_step+1)};
    const requested=scene.diagram||"auto";
    const ids=projects.rules.diagram_ids.filter(x=>x!=="static"&&x!=="auto");
    const id=requested==="auto"?(ids.includes(slug)?slug:null):(ids.includes(requested)?requested:null);
    return id?{kind:"diagram",key:"diagram:"+id,label:"Схема: "+id}:{kind:"static",key:"static",label:"Стандартний фон"};
  }
  function build(config,options={}) {
    const slug=options.slug,preview=!!options.preview;
    if(!projects.slugValid(slug))throw Error("Вкажи коректний ідентифікатор проєкту.");
    const project=projects.normalize(config,{slug,preview});
    const assets=new Map(),rows=[],warnings=[];
    let next=0,hasSceneAudio=false,captionCount=0,fastCount=0,repeatCount=0;
    function asset(path,usage){
      if(!path)return;
      if(!assets.has(path))assets.set(path,{path,uses:[]});
      assets.get(path).uses.push(usage);
    }
    for(let i=0;i<project.scenes.length;i++){
      const scene=project.scenes[i],frames=roundEven(scene.seconds*FPS);
      const start=next,end=start+frames;next=end;
      const caption=cleanText(scene.caption??scene.narration),characters=Array.from(caption).length;
      const cps=characters*FPS/frames,view=visual(scene,slug);
      const notes=[];
      if(!caption)notes.push("Субтитри відсутні.");
      else{captionCount++;if(cps>GUIDE_CPS){fastCount++;notes.push("Темп читання вище редакторського орієнтира "+GUIDE_CPS+" симв./с.");}}
      if(i&&rows[i-1].visual.key===view.key){repeatCount++;notes.push("Та сама основа візуалізації, що й у попередній сцені.");}
      if(scene.audio){hasSceneAudio=true;notes.push("Файл голосу/аудіо може подовжити сцену.");}
      asset(scene.image,"Сцена "+(i+1)+": зображення");
      asset(scene.audio,"Сцена "+(i+1)+": аудіо");
      rows.push({index:i,title:scene.title,caption,characters,cps,frames,startFrame:start,endFrame:end,
        start:stamp(start),end:stamp(end),seconds:frames/FPS,visual:view,notes});
    }
    const limit=preview?projects.rules.max_preview_seconds:projects.rules.max_total_seconds;
    if(next>Math.floor(limit*FPS))throw Error("Після округлення до кадрів тривалість перевищує "+limit+" с. Скороти сценарій.");
    let music={kind:"none",label:"Без фонової музики"};
    if(project.music){asset(project.music,"Фонова музика");music={kind:"file",label:"Файл: "+project.music};if(project.soundtrack)warnings.push("Власний музичний файл має пріоритет над процедурною музикою.");}
    else if(project.soundtrack)music={kind:"generated",label:"Генератор: "+project.soundtrack.style+" · "+Math.round(project.soundtrack.volume*100)+"%"};
    if(hasSceneAudio)warnings.push("Є аудіофайли сцен. Python перевіряє їхню тривалість і може збільшити час сцен; SRT за плановим часом вимкнено.");
    if(fastCount)warnings.push(fastCount+" сцен(и) з темпом читання понад "+GUIDE_CPS+" симв./с.");
    if(captionCount<rows.length)warnings.push((rows.length-captionCount)+" сцен(и) без субтитрів.");
    if(repeatCount)warnings.push(repeatCount+" повтор(и) основи візуалізації між сусідніми сценами. Перевір, чи зміст справді потребує тієї самої основи.");
    return {schema:"avs-production-plan-v1",title:project.title,slug,mode:preview?"Preview":"Full HD",fps:FPS,
      totalFrames:next,totalSeconds:next/FPS,end:stamp(next),guideCps:GUIDE_CPS,captionCount,fastCount,repeatCount,
      hasSceneAudio,canExportSrt:!hasSceneAudio&&captionCount>0,rows,assets:[...assets.values()],music,warnings,
      scope:"Планові кадри зі сценарію без вимірювання медіа та синтезу голосу. Не підтверджує компонування, наявність матеріалів або готовий MP4."};
  }
  function sceneAt(plan,frame) {
    if(!Number.isSafeInteger(frame)||frame<0||frame>=plan.totalFrames)throw Error("Кадр поза межами монтажної шкали.");
    return plan.rows.find(r=>frame>=r.startFrame&&frame<r.endFrame).index;
  }
  function toSrt(plan) {
    if(!plan.canExportSrt)throw Error("Немає придатних субтитрів або тривалість залежить від аудіофайлів сцен.");
    let count=0;
    return plan.rows.filter(r=>r.caption).map(r=>(++count)+"\n"+stamp(r.startFrame,true)+" --> "+stamp(r.endFrame,true)+"\n"+r.caption+"\n").join("\n");
  }
  return Object.freeze({build,sceneAt,toSrt,stamp,roundEven,FPS,GUIDE_CPS});
});

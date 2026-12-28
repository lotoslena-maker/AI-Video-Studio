/* Existing editor integration: local-only scene navigation and exports. */
(function productionUI(){
  "use strict";
  const el=id=>document.getElementById(id);
  const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node};
  let plan=null,lastSelected=-1,requestedFrame=null;
  const seek=el("prodSeek"),bar=el("prodBar"),body=el("prodRows"),assets=el("prodAssets"),notes=el("prodNotes");
  function setCursor(frame){
    seek.value=String(frame);
    el("prodPosition").textContent=AVSProduction.stamp(frame)+" · кадр "+(frame+1)+" / "+plan.totalFrames+" · сцена "+(AVSProduction.sceneAt(plan,frame)+1);
    seek.setAttribute("aria-valuetext",el("prodPosition").textContent);
  }
  function selectFrame(frame,focusRow=false){
    if(!plan)return;
    const i=AVSProduction.sceneAt(plan,frame);
    if(i===selected){setCursor(frame);return;}
    requestedFrame=frame;selected=i;clearPicture();syncEditor();display();
    if(focusRow){
      const target=el("prodScene"+i);if(target)target.focus();
    }
  }
  function clear(){
    plan=null;requestedFrame=null;lastSelected=-1;
    bar.replaceChildren();body.replaceChildren();assets.replaceChildren();notes.replaceChildren();
    el("prodSummary").textContent="";el("prodPosition").textContent="—";
    el("prodMusic").textContent="—";seek.disabled=true;seek.removeAttribute("aria-valuetext");
    el("prodSrt").disabled=true;el("prodReport").disabled=true;
  }
  function update(){
    try{
      const next=AVSProduction.build(data,{slug:el("slug").value.trim(),preview:el("quality").value==="true"});
      const row=next.rows[selected];
      if(!row)throw Error("Невідома вибрана сцена.");
      const old=Number(seek.value);
      const frame=requestedFrame!==null&&requestedFrame>=row.startFrame&&requestedFrame<row.endFrame?requestedFrame:
        (lastSelected===selected&&old>=row.startFrame&&old<row.endFrame?old:row.startFrame);
      requestedFrame=null;lastSelected=selected;plan=next;
      bar.replaceChildren();body.replaceChildren();assets.replaceChildren();notes.replaceChildren();
      const n=plan.rows.length;
      el("prodStatus").textContent="Структуру та планову тривалість перевірено. Матеріали й компонування ще потребують Python --validate.";
      el("prodSummary").textContent=n+" сцен · "+plan.end+" · "+plan.totalFrames+" кадрів · "+plan.mode;
      el("prodMusic").textContent=plan.music.label;
      for(const r of plan.rows){
        const button=make("button",String(r.index+1),"prod-segment"+(r.index===selected?" prod-active":""));
        button.type="button";button.style.flexGrow=String(r.frames);
        button.title=r.title+" · "+r.start+" – "+r.end;
        button.setAttribute("aria-label", "Сцена "+(r.index+1)+": "+r.title+", "+r.start+" – "+r.end);
        button.setAttribute("aria-pressed",String(r.index===selected));
        button.onclick=()=>selectFrame(r.startFrame,true);bar.append(button);
        const tr=make("tr",undefined,r.index===selected?"prod-current":"");
        const td=make("td"),jump=make("button",(r.index+1)+". "+r.title,"prod-jump");
        jump.id="prodScene"+r.index;jump.type="button";jump.setAttribute("aria-pressed",String(r.index===selected));
        jump.onclick=()=>selectFrame(r.startFrame,true);td.append(jump);tr.append(td);
        for(const value of [r.start+" → "+r.end,r.seconds.toFixed(3)+" с",r.caption?r.cps.toFixed(1)+" симв./с":"—",r.visual.label,r.notes.join(" ")||"—"]){
          tr.append(make("td",value));
        }
        body.append(tr);
      }
      if(!plan.assets.length)assets.append(make("li","Зовнішні файли в сценарії не зазначено."));
      for(const file of plan.assets)assets.append(make("li",file.path+" — "+file.uses.join("; ")));
      if(!plan.warnings.length)notes.append(make("li","За цими редакторськими правилами зауважень немає."));
      for(const warning of plan.warnings)notes.append(make("li",warning));
      seek.min="0";seek.max=String(plan.totalFrames-1);seek.disabled=false;setCursor(frame);
      el("prodSrt").disabled=!plan.canExportSrt;el("prodReport").disabled=false;
      el("prodSrtHint").textContent=plan.hasSceneAudio?"SRT вимкнено: тривалість аудіофайлів сцен ще невідома.":plan.captionCount?"SRT містить планові субтитри без голосу. Звір таймінг із фактичним MP4; Piper може змінити тривалість.":"Додай хоча б один субтитр для SRT.";
    }catch(error){
      clear();el("prodStatus").textContent=error.message;el("prodSrtHint").textContent="Виправ сценарій, щоб відновити монтажну шкалу.";
    }
  }
  function download(name,text,type){
    const url=URL.createObjectURL(new Blob([text],{type}));
    const a=make("a");a.href=url;a.download=name;document.body.append(a);
    try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  }
  seek.oninput=()=>selectFrame(Number(seek.value));
  el("prodSrt").onclick=()=>{if(plan&&plan.canExportSrt)download(plan.slug+".planned.srt",AVSProduction.toSrt(plan),"text/plain;charset=utf-8")};
  el("prodReport").onclick=()=>{if(plan)download(plan.slug+".production-plan.json",JSON.stringify(plan,null,2)+"\n","application/json;charset=utf-8")};
  window.updateProductionDesk=update;
  update();
})();

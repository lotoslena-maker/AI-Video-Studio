/* Original bounded teaching arithmetic. All examples are local and synthetic. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.AVSLabsCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const ROUTES=Object.freeze({
    rnn_sequence:['rnn-foundations','rnn','rnn_step'],transformer_attention:['attention-foundations','attention','dot_product'],
    llm_limits:['llm-foundations','llm','uniform_probability'],rag_evidence:['rag-foundations','rag','overlap'],
    mcp_tools:['mcp-foundations','mcp','mean'],agent_control:['agent-foundations','agent','remaining_budget'],
    rl_feedback:['rl-foundations','rl','td_target'],dqn_target:['dqn-foundations','dqn','dqn_target']
  });
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const finite=v=>typeof v==='number'&&Number.isFinite(v);
  function require(ok,message){if(!ok)throw Error(message);}
  function numeric(v,label,low=-1000000,high=1000000){require(finite(v)&&v>=low&&v<=high,label+': недопустиме число.');return v;}
  function vector(v,label,min=1,max=32){require(Array.isArray(v)&&v.length>=min&&v.length<=max,label+': недопустимий розмір.');v.forEach(x=>numeric(x,label));return v;}
  function words(v,label){require(Array.isArray(v)&&v.length>0&&v.length<=32&&v.every(x=>typeof x==='string'&&x.length>0&&x.length<=100),label+': потрібен короткий список термінів.');return v;}
  function dot(a,b){vector(a,'Вектор A');vector(b,'Вектор B');require(a.length===b.length,'Розміри векторів не збігаються.');return a.reduce((sum,v,i)=>sum+v*b[i],0);}
  function softmax(logits,temperature=1){vector(logits,'Логіти');numeric(temperature,'Температура',0.001,1000);const scaled=logits.map(v=>v/temperature),m=Math.max(...scaled),exp=scaled.map(v=>Math.exp(v-m)),sum=exp.reduce((a,b)=>a+b,0);return exp.map(v=>v/sum);}
  function coverage(query,document){words(query,'Запит');words(document,'Документ');const q=[...new Set(query)],d=new Set(document);return q.filter(t=>d.has(t)).length/q.length;}
  function calculatePractice(p){
    require(record(p)&&record(p.parameters),'Немає параметрів числової вправи.');const v=p.parameters;
    switch(p.calculator){
      case 'rnn_step':return numeric(v.weight,'Вага')*numeric(v.previous,'Попередній стан')+numeric(v.input,'Вхід');
      case 'dot_product':return dot(v.a,v.b);
      case 'uniform_probability':require(Number.isInteger(v.count)&&v.count>=1&&v.count<=10000,'Неправильна кількість варіантів.');return 1/v.count;
      case 'overlap':return coverage(v.query,v.document);
      case 'mean':vector(v.values,'Значення');return v.values.reduce((a,b)=>a+b,0)/v.values.length;
      case 'remaining_budget':require(Number.isInteger(v.budget)&&Number.isInteger(v.spent)&&v.budget>=0&&v.budget<=1000&&v.spent>=0&&v.spent<=v.budget,'Неправильний бюджет.');return v.budget-v.spent;
      case 'td_target':numeric(v.reward,'Винагорода');numeric(v.gamma,'Дисконт',0,1);numeric(v.next_value,'Наступна цінність');require(typeof v.terminal==='boolean','Прапорець завершення має бути логічним.');return v.reward+(v.terminal?0:v.gamma*v.next_value);
      case 'dqn_target':numeric(v.reward,'Винагорода');numeric(v.gamma,'Дисконт',0,1);vector(v.next_q,'Наступні Q');require(typeof v.terminal==='boolean','Прапорець завершення має бути логічним.');return v.reward+(v.terminal?0:v.gamma*Math.max(...v.next_q));
      default:throw Error('Непідтримуваний тип числової вправи.');
    }
  }
  function validateDemo(d){
    require(record(d)&&d.schema==='avs.lab-demo/1'&&record(d.parameters),'Непідтримувані дані досліду.');const p=d.parameters;
    switch(d.kind){
      case 'rnn':vector(p.sequence,'Послідовність',4,4);require([0,1,2].includes(p.sequence[3]),'Останній вхід має бути 0, 1 або 2.');numeric(p.initial,'Початковий стан');numeric(p.weight,'Вага',-1,1);break;
      case 'attention':vector(p.query,'Запит',2,2);require(Array.isArray(p.keys)&&p.keys.length===3&&Array.isArray(p.values)&&p.values.length===3,'Очікуються три ключі та три значення.');[...p.keys,...p.values].forEach(v=>vector(v,'Вектор',2,2));break;
      case 'llm':words(p.tokens,'Токени');vector(p.logits,'Логіти');require(p.tokens.length===p.logits.length,'Токени й логіти не узгоджені.');break;
      case 'rag':{
        words(p.query_tokens,'Запит');require(Array.isArray(p.documents)&&p.documents.length===3,'Потрібні три синтетичні документи.');const ids=new Set();
        for(const doc of p.documents){require(record(doc)&&typeof doc.id==='string'&&/^[A-Z]$/.test(doc.id)&&!ids.has(doc.id)&&typeof doc.title==='string'&&doc.title.length<=200&&typeof doc.text==='string'&&doc.text.length<=2000,'Некоректний документ.');ids.add(doc.id);words(doc.tokens,'Терміни документа');}break;
      }
      case 'mcp':require(record(p.groups)&&Object.keys(p.groups).length===2&&own(p.groups,'A')&&own(p.groups,'B'),'Очікуються лише групи A і B.');vector(p.groups.A,'Група A');vector(p.groups.B,'Група B');break;
      case 'agent':require(Number.isInteger(p.budget)&&p.budget>=1&&p.budget<=10&&Array.isArray(p.outcomes)&&p.outcomes.length>=1&&p.outcomes.length<=10&&p.outcomes.every(v=>v==='retry'||v==='success'),'Некоректні обмеження локального агента.');break;
      case 'rl':require(Array.isArray(p.actions)&&p.actions.length===2,'Потрібні дві дії.');numeric(p.gamma,'Дисконт',0,1);require([0,0.5,0.9].includes(p.gamma),'Базовий дисконт має бути 0, 0.5 або 0.9.');for(const a of p.actions){require(record(a)&&typeof a.name==='string'&&a.name.length<=100,'Неправильна назва дії.');numeric(a.reward,'Винагорода');numeric(a.next_value,'Наступна цінність');}break;
      case 'dqn':numeric(p.reward,'Винагорода');numeric(p.gamma,'Дисконт',0,1);vector(p.next_q,'Наступні Q');numeric(p.prediction,'Поточний прогноз');require(typeof p.terminal==='boolean','Прапорець завершення має бути логічним.');break;
      default:throw Error('Невідомий тип лабораторії.');
    }
    return d;
  }
  function optionsFor(d){
    validateDemo(d);
    const p=d.parameters;let choices;
    switch(d.kind){
      case 'rnn':choices=['Останнє значення входу',String(p.sequence[3]),[['0','0'],['1','1'],['2','2']]];break;
      case 'attention':choices=['Вектор запиту Q','q0',[['q0','['+p.query.join(', ')+']'],['q1','[0, 1]'],['q2','[1, 1]']]];break;
      case 'llm':choices=['Температура','1',[['0.5','0,5'],['1','1'],['2','2']]];break;
      case 'rag':choices=['Запит до синтетичних джерел','baseline',[['baseline',p.query_tokens.join(' · ')],['video','відео'],['missing','джерело — перевірка пошуку']]];break;
      case 'mcp':choices=['Аргумент group','A',[['A','Група A'],['B','Група B'],['unknown','Невідома група — перевірити відмову']]];break;
      case 'agent':choices=['Сценарій локальних спроб','retry',[['retry','Заданий сценарій'],['success','Успіх із першої спроби'],['exhausted','Вичерпання бюджету']]];break;
      case 'rl':choices=['Коефіцієнт дисконту γ',String(p.gamma),[['0','0'],['0.5','0,5'],['0.9','0,9']]];break;
      case 'dqn':choices=['Чи завершується епізод?',String(p.terminal),[['false','Ні — є наступний стан'],['true','Так — наступну Q не додаємо']]];break;
    }
    return {label:choices[0],initial:choices[1],options:choices[2].map(([value,label])=>({value,label}))};
  }
  const fmt=x=>typeof x==='number'?x.toLocaleString('uk-UA',{maximumFractionDigits:6}):String(x);
  function trace(labels){return labels.map(([label,detail])=>({label,detail}));}
  function runDemo(d,option){
    const controls=optionsFor(d),selected=option===undefined?controls.initial:option;
    require(typeof selected==='string'&&controls.options.some(v=>v.value===selected),'Невідомий параметр досліду.');const p=d.parameters;
    if(d.kind==='rnn'){
      const sequence=p.sequence.slice();sequence[3]=Number(selected);let h=p.initial;
      const rows=sequence.map((x,i)=>{const previous=h;h=p.weight*previous+x;return [i+1,x,previous,h];});
      return {title:'Послідовне оновлення стану',summary:'Кожен новий стан залежить від поточного входу й попереднього стану. Це лінійний навчальний приклад, а не реалізація LSTM.',columns:['Крок t','Вхід xₜ','Попередній h','Новий hₜ'],rows,result:{sequence,states:rows.map(r=>r[3]),final:h},trace:trace([['Початок','h₀ = '+fmt(p.initial)+'.'],...rows.map(r=>['Крок '+r[0],fmt(p.weight)+' × '+fmt(r[2])+' + '+fmt(r[1])+' = '+fmt(r[3])]),['Підсумок','Кінцевий стан: '+fmt(h)+'. Порядок входів впливає на результат.']])};
    }
    if(d.kind==='attention'){
      const query={q0:p.query.slice(),q1:[0,1],q2:[1,1]}[selected],raw=p.keys.map(k=>dot(query,k)),scaled=raw.map(v=>v/Math.sqrt(query.length)),weights=softmax(scaled),output=p.values[0].map((_,j)=>weights.reduce((sum,w,i)=>sum+w*p.values[i][j],0));
      return {title:'Один запит уваги',summary:'Ваги нормуються до суми 1. Вихід — зважена сума заданих V; це не доказ істинності тексту й не повний Transformer.',columns:['Ключ K','Q · K','Оцінка / √2','Вага softmax','Значення V'],rows:p.keys.map((k,i)=>['['+k.join(', ')+']',raw[i],scaled[i],weights[i],'['+p.values[i].join(', ')+']']),result:{query,raw,scaled,weights,output},trace:trace([['Запит','Q = ['+query.join(', ')+'].'],['Ключі','Три ключі: '+p.keys.map(k=>'['+k.join(', ')+']').join('; ')+'.'],['Добутки',raw.map(fmt).join('; ')+'.'],['Масштабування','Ділимо на √2: '+scaled.map(fmt).join('; ')+'.'],['Ваги','Softmax: '+weights.map(fmt).join('; ')+'. Сума = '+fmt(weights.reduce((a,b)=>a+b,0))+'.'],['Вихід','Σ вага × V = ['+output.map(fmt).join('; ')+'].']])};
    }
    if(d.kind==='llm'){
      const temperature=Number(selected),probabilities=softmax(p.logits,temperature),best=probabilities.indexOf(Math.max(...probabilities));
      return {title:'Температура та ймовірності наступного токена',summary:'Це три задані логіти. Температура змінює розподіл, але не перевіряє факти; справжня мовна модель тут не запускається.',columns:['Токен','Логіт','Логіт / T','Ймовірність'],rows:p.tokens.map((t,i)=>[t,p.logits[i],p.logits[i]/temperature,probabilities[i]]),result:{temperature,probabilities,best_token:p.tokens[best]},trace:trace([['Кандидати',p.tokens.join(' · ')+'.'],['Задані оцінки','Логіти: '+p.logits.map(fmt).join('; ')+'.'],['Температура','T = '+fmt(temperature)+'.'],['Нормування','Від scaled logits віднімаємо максимум перед exp — це зберігає softmax.'],['Розподіл',probabilities.map(fmt).join('; ')+'. Сума = '+fmt(probabilities.reduce((a,b)=>a+b,0))+'.'],['Межа висновку','Найімовірніший у цьому прикладі: «'+p.tokens[best]+'». Ймовірність токена не є ймовірністю істинності твердження.']])};
    }
    if(d.kind==='rag'){
      const query={baseline:p.query_tokens,video:['відео'],missing:['джерело']}[selected],ranked=p.documents.map(doc=>({doc,score:coverage(query,doc.tokens)})).sort((a,b)=>b.score-a.score||a.doc.id.localeCompare(b.doc.id)),hits=ranked.filter(r=>r.score>0),answer=hits.length?'Цитата з синтетичного документа '+hits[0].doc.id+': '+hits[0].doc.text:'Немає збігів у цих джерелах. Відповідь не сформовано.';
      return {title:'Пошук із перевірюваним джерелом',summary:'Збіг термінів — проста навчальна міра, без embeddings і мовної моделі. Найкращий збіг ще не доводить повноти або істинності джерела.',columns:['Документ','Терміни','Збіг / кількість термінів запиту','Текст джерела'],rows:ranked.map(r=>[r.doc.id+' · '+r.doc.title,r.doc.tokens.join(' · '),r.score,r.doc.text]),result:{query,ranking:ranked.map(r=>({id:r.doc.id,score:r.score})),retrieved: hits.map(r=>r.doc.id),answer,abstained:!hits.length},evidence:{query,documents:p.documents,answer},trace:trace([['Запит',query.join(' · ')+'.'],['Джерела','Використовуємо лише три синтетичні документи, вбудовані у сторінку.'],['Пошук','Рахуємо унікальні збіги термінів / число унікальних термінів запиту.'],['Ранжування',ranked.map(r=>r.doc.id+': '+fmt(r.score)).join('; ')+'.'],['Опора',hits.length?'Перше джерело: '+hits[0].doc.id+'.':'Жоден документ не має збігу.'],['Відповідь',answer]])};
    }
    if(d.kind==='mcp'){
      const request={jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'get_group_mean',arguments:{group:selected}}},valid=(selected==='A'||selected==='B')&&own(p.groups,selected);
      const result=valid?{group:selected,count:p.groups[selected].length,mean:p.groups[selected].reduce((a,b)=>a+b,0)/p.groups[selected].length}:null;
      const response=valid?{jsonrpc:'2.0',id:2,result:{content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result,isError:false}}:{jsonrpc:'2.0',id:2,error:{code:-32602,message:'Неприпустиме значення group; дозволено A або B.'}};
      const catalogue={tools:[{name:'get_group_mean',description:'Середнє значення синтетичної групи',inputSchema:{type:'object',properties:{group:{type:'string',enum:['A','B']}},required:['group'],additionalProperties:false}}]};
      return {title:'Контракт інструмента і локальна перевірка',summary:'Це локальна модель фрагмента взаємодії MCP, а не підключений MCP-сервер. Ініціалізацію та транспорт тут не реалізовано.',columns:['Поле','Значення','Пояснення'],rows:[['Інструмент','get_group_mean','Дозволений інструмент'],['group',selected,'Валідатор приймає тільки A або B'],['Стан',valid?'Успіх':'Відмова','Некоректні аргументи не обчислюються'],['Середнє',valid?result.mean:'—',valid?'На синтетичних числах':'Результат відсутній']],result:{valid,...(result||{}),request,response},evidence:{discovery:{jsonrpc:'2.0',id:1,result:catalogue},request,response},trace:trace([['Каталог','tools/list показує назву та схему аргументів.'],['Вибір','Обираємо get_group_mean.'],['Аргумент','group = '+selected+'.'],['Валідація',valid?'Аргумент відповідає enum [A, B].':'Аргумент відхилено; функція не викликається.'],['Виконання',valid?'Сума '+fmt(p.groups[selected].reduce((a,b)=>a+b,0))+' / '+result.count+' = '+fmt(result.mean)+'.':'Нових даних не створено.'],['Відповідь',valid?'Структурований результат із count і mean.':'Повернуто локальну навчальну помилку −32602. Обери A або B для відновлення.']])};
    }
    if(d.kind==='agent'){
      const outcomes=selected==='success'?['success']:selected==='exhausted'?Array(p.budget+1).fill('retry'):p.outcomes.slice();let attempts=0,success=false;const rows=[];
      while(attempts<p.budget&&!success&&attempts<outcomes.length){const outcome=outcomes[attempts];attempts++;success=outcome==='success';rows.push([attempts,outcome==='success'?'Успіх':'Повтор потрібен',p.budget-attempts]);}
      const remaining=p.budget-attempts,status=success?'Завершено':remaining===0?'Зупинено: бюджет вичерпано':'Зупинено: сценарій завершився';
      return {title:'Обмежений цикл дій',summary:'Це локальна модель керування спробами. Вона не викликає зовнішніх інструментів і не виконує автономних дій поза сторінкою.',columns:['Спроба','Результат','Залишок бюджету'],rows,result:{attempts,remaining,success,status},trace:trace([['Мета','Досягти успіху в заданому синтетичному сценарії.'],['Межі','Ліміт: '+p.budget+' спроб. Перевірка бюджету перед кожною дією.'],['План','Сценарій: '+outcomes.map(v=>v==='success'?'успіх':'повтор').join(' → ')+'.'],['Дії','Фактично виконано спроб: '+attempts+'.'],['Перевірка','Успіх: '+(success?'так':'ні')+'. Залишок: '+remaining+'.'],['Зупинка',status+'. Після зупинки нові спроби не виконуються.']])};
    }
    if(d.kind==='rl'){
      const gamma=Number(selected),scores=p.actions.map(a=>a.reward+gamma*a.next_value),max=Math.max(...scores),best=p.actions.filter((_,i)=>Math.abs(scores[i]-max)<1e-12).map(a=>a.name);
      return {title:'Негайна винагорода та наступна цінність',summary:'Числа наступної цінності задані вручну. Вибір порівнюється лише за цими припущеннями; політика не навчається.',columns:['Дія','Винагорода r','V наступного стану','γ × V','r + γV'],rows:p.actions.map((a,i)=>[a.name,a.reward,a.next_value,gamma*a.next_value,scores[i]]),result:{gamma,scores,best,tied:best.length>1},trace:trace([['Стан','Дві допустимі дії в синтетичному переході.'],['Винагорода',p.actions.map(a=>a.name+': '+fmt(a.reward)).join('; ')+'.'],['Майбутнє','Наступні V: '+p.actions.map(a=>fmt(a.next_value)).join('; ')+'.'],['Дисконт','γ = '+fmt(gamma)+'.'],['Обчислення',scores.map(fmt).join('; ')+'.'],['Порівняння',best.length>1?'Нічия: обидві дії мають '+fmt(max)+'. Унікального кращого варіанта немає.':'За заданими числами більша оцінка в дії «'+best[0]+'».']])};
    }
    const terminal=selected==='true',maxNext=Math.max(...p.next_q),bootstrap=terminal?0:p.gamma*maxNext,target=p.reward+bootstrap,error=target-p.prediction,loss=error**2;
    return {title:'Числова ціль DQN для одного переходу',summary:'Q-значення задані вручну. Ціль використовує максимум наступних Q, а для термінального переходу — тільки винагороду. Модель не тренується.',columns:['Величина','Значення','Операція'],rows:[['Винагорода',p.reward,'r'],['Максимум наступних Q',maxNext,'max Q(s′, a′)'],['Bootstrap',bootstrap,terminal?'Термінальний перехід: 0':'γ × max Q'],['Ціль',target,'r + bootstrap'],['Прогноз Q',p.prediction,'Задане число'],['Квадрат помилки',loss,'(ціль − прогноз)²']],result:{terminal,max_next:maxNext,bootstrap,target,prediction:p.prediction,error,loss},trace:trace([['Перехід','r = '+fmt(p.reward)+', прогноз Q = '+fmt(p.prediction)+'.'],['Завершення','terminal = '+String(terminal)+'.'],['Наступні Q',p.next_q.map(fmt).join('; ')+'. Максимум '+fmt(maxNext)+'.'],['Ціль',fmt(p.reward)+' + '+fmt(bootstrap)+' = '+fmt(target)+'.'],['Помилка',fmt(target)+' − '+fmt(p.prediction)+' = '+fmt(error)+'.'],['Навчальний сигнал','Квадрат TD-помилки = '+fmt(loss)+'. Показано MSE одного переходу; оновлення ваг не виконується.']])};
  }
  function validateBundle(data,core){
    require(record(data)&&data.schema==='avs.labs/1'&&Array.isArray(data.lessons)&&data.lessons.length===8,'Очікуються вісім лабораторій.');require(core&&typeof core.validateLesson==='function','Немає спільного модуля уроків.');const seen=new Set();
    for(const item of data.lessons){
      require(record(item)&&typeof item.course_id==='string'&&own(ROUTES,item.course_id)&&!seen.has(item.course_id),'Невідомий або повторений маршрут лабораторії.');seen.add(item.course_id);const route=ROUTES[item.course_id];
      core.validateLesson(item.lesson);require(item.lesson.id===route[0]&&item.demo?.kind===route[1]&&item.lesson.practice.calculator===route[2],'Дані не відповідають маршруту уроку.');
      require(item.lesson.language==='uk'&&Number.isInteger(item.lesson.minutes)&&item.lesson.minutes>=1&&item.lesson.minutes<=120,'Неправильна мова або час уроку.');validateDemo(item.demo);
      const expected=calculatePractice(item.lesson.practice);require(finite(expected)&&Math.abs(expected-item.lesson.practice.expected_value)<=1e-10,'Ключ числової вправи не відповідає її параметрам.');
      for(const option of optionsFor(item.demo).options){const output=runDemo(item.demo,option.value);require(output.trace.length===6&&output.rows.length>0,'Дослід не має повного числового розбору.');}
    }return data;
  }
  function selectLesson(data,search='',defaultId='rnn_sequence'){
    require(typeof search==='string'&&search.length<=512,'Неправильний маршрут.');const query=new URLSearchParams(search),ids=query.getAll('lesson');require(ids.length<=1,'Параметр lesson задано кілька разів.');const id=ids.length?ids[0]:defaultId;require(own(ROUTES,id),'Такого уроку немає у цьому пакеті.');const lesson=data.lessons.find(x=>x.course_id===id);require(lesson,'Файл уроку відсутній.');return lesson;
  }
  return {ROUTES,dot,softmax,coverage,calculatePractice,validateDemo,optionsFor,runDemo,validateBundle,selectLesson};
});

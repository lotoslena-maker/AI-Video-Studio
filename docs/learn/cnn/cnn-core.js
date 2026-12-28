/* Original, bounded arithmetic for the one-channel CNN teaching example. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;root.AVSCNNCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function require(ok,message){if(!ok)throw Error(message);}
  function matrix(value,label,limit=1e12){
    require(Array.isArray(value)&&value.length>0&&value.length<=32,label+': очікується матриця до 32 рядків.');
    const cols=value[0]?.length;require(Number.isInteger(cols)&&cols>0&&cols<=32,label+': неправильна ширина.');
    require(value.every(row=>Array.isArray(row)&&row.length===cols&&row.every(v=>finite(v)&&Math.abs(v)<=limit)),label+': потрібні скінченні числа у допустимому діапазоні прямокутної матриці.');
    return [value.length,cols];
  }
  function integer(value,min,max,label){require(Number.isInteger(value)&&value>=min&&value<=max,label+': недопустиме ціле число.');return value;}
  function shape(n,k,stride,padding){const d=Math.floor((n+2*padding-k)/stride)+1;require(d>0&&d<=64,'Розмір виходу має бути від 1 до 64.');return d;}
  function convolve(input,kernel,options={}){
    require(object(options),'Параметри згортки мають бути об’єктом.');
    require(Object.keys(options).every(k=>['stride','padding','bias'].includes(k)),'Невідомий параметр згортки.');
    const [h,w]=matrix(input,'Вхід',1000),[kh,kw]=matrix(kernel,'Фільтр',1000);
    const stride=integer(options.stride??1,1,32,'Крок'),padding=integer(options.padding??0,0,16,'Відступ'),bias=options.bias??0;
    require(finite(bias)&&Math.abs(bias)<=1000,'Зміщення має бути скінченним числом від −1000 до 1000.');
    const rows=shape(h,kh,stride,padding),cols=shape(w,kw,stride,padding),windows=[];
    const output=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>{
      const origin=[r*stride-padding,c*stride-padding];
      const patch=Array.from({length:kh},(_,i)=>Array.from({length:kw},(_,j)=>input[origin[0]+i]?.[origin[1]+j]??0));
      const products=patch.map((row,i)=>row.map((v,j)=>v*kernel[i][j]));
      const sum=products.flat().reduce((a,b)=>a+b,bias);
      windows.push({row:r,col:c,origin,patch,products,sum});return sum;
    }));return {output,windows,shape:[rows,cols]};
  }
  function relu(input){matrix(input,'Карта ознак');return input.map(row=>row.map(v=>Math.max(0,v)));}
  function pool(input,options={}){
    require(object(options),'Параметри пулінгу мають бути об’єктом.');require(Object.keys(options).every(k=>['size','stride'].includes(k)),'Невідомий параметр пулінгу.');
    const [h,w]=matrix(input,'Карта активацій'),size=integer(options.size??2,1,32,'Вікно пулінгу'),stride=integer(options.stride??1,1,32,'Крок пулінгу');
    const rows=shape(h,size,stride,0),cols=shape(w,size,stride,0),windows=[];
    const output=Array.from({length:rows},(_,r)=>Array.from({length:cols},(_,c)=>{
      const patch=Array.from({length:size},(_,i)=>input[r*stride+i].slice(c*stride,c*stride+size));
      const value=Math.max(...patch.flat());windows.push({row:r,col:c,patch,value});return value;
    }));return {output,windows,shape:[rows,cols]};
  }
  function validateDemo(d){
    require(object(d)&&d.schema==='avs.cnn-demo/1','Непідтримувані дані CNN.');
    const [h,w]=matrix(d.input,'Вхід'),[kh,kw]=matrix(d.kernel,'Фільтр');
    require(h===5&&w===5&&kh===3&&kw===3,'Урок очікує вхід 5 × 5 і фільтр 3 × 3.');
    require(d.input.flat().every(v=>v===0||v===1),'Вхід уроку має бути двійковою синтетичною матрицею.');
    require(d.bias===0&&object(d.defaults)&&d.defaults.stride===1&&d.defaults.padding===0&&d.defaults.pool_size===2&&d.defaults.pool_stride===1,'Неправильні базові параметри.');
    const conv=convolve(d.input,d.kernel,{stride:1,padding:0,bias:d.bias}),activation=relu(conv.output),pooled=pool(activation,{size:2,stride:1});
    require(object(d.expected),'Немає контрольних результатів.');
    for(const [name,result] of [['convolution',conv.output],['relu',activation],['pool',pooled.output]])require(JSON.stringify(d.expected[name])===JSON.stringify(result),'Контрольна матриця '+name+' не узгоджується з обчисленнями.');
    return d;
  }
  return {matrix,convolve,relu,pool,validateDemo};
});

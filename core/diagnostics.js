
(() => {
 const endpoint = 'https://script.google.com/macros/s/AKfycbxC40F2oWS9njTcqMmhQP7nRsM5TB126qI5u0juZ0mFvIUwuUXroJ_9RylV5i34SJ9s/exec';
 const reportPreference='sp_diagnostics_enabled_v1';
 let reportPreferenceReady=false;
 function reportingEnabled(){
   const control=document.getElementById('sp-report-consent');
   if(control&&reportPreferenceReady)return control.checked;
   try{return localStorage.getItem(reportPreference)!=='off';}catch(_){return true;}
 }
 document.addEventListener('DOMContentLoaded',()=>{
   const control=document.getElementById('sp-report-consent');
   if(!control)return;
   try{control.checked=localStorage.getItem(reportPreference)!=='off';}catch(_){}
   reportPreferenceReady=true;
   control.addEventListener('change',()=>{try{localStorage.setItem(reportPreference,control.checked?'on':'off');}catch(_){}});
 });
 const paramKeys=['shape','planter','w','d','h','hMax','wall','floor','rad','circleTiers','tierStep','tierRaised','boxStepRows','boxStepStyle','boxStepAxis','doubleCut','cutDrop','profileAngle','profileX','boxStepH','boxStepMode','boxStepHeightUnit','boxStepRowH','divMode','cols','rows','radialCount','centerPocket','divPatternSize','customX','customY','divt','divh','bladeDepth','bladeLength','bladeCurve','effDivH','availDivH','maxDivH','scoop','pattern','dividerPattern','patSize','patGap','patternDividers','hasLid','lidType','knobShape','lidSize','lidThick','lidLip','lidPattern','lidPatternSize','lidPatternGap'];
 const safeEnums=new Set(['box','circle','hex','heart','star','none','solid','grid','custom','radial','honeycomb','hearts','circles','diamond','stars','arch','depth','width','auto','manual','percent','knob','sphere','hole']);
 function safeParams(params){
   if(!params)return null;
   const safe={};
   for(const k of paramKeys){
     const v=params[k];
     if(typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'||safeEnums.has(v))safe[k]=v;
     else if(Array.isArray(v)&&v.length<=16&&v.every(n=>typeof n==='number'&&Number.isFinite(n)))safe[k]=v.slice();
   }
   return safe;
 }
 function report(kind, details, params) {
  try {
   if (!reportingEnabled()) return Promise.resolve(false);
   if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) return Promise.resolve(false);
   const payload={version:'V6.72',kind,details:{...details,build:'V6.72'},params:safeParams(params)};
   return fetch(endpoint,{method:'POST',mode:'no-cors',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,headers:{'Content-Type':'text/plain'},body:JSON.stringify(payload)})
     .then(()=>true).catch(()=>{console.warn('slowprints: nie udało się przesłać diagnostyki');return false;});
  } catch (_) {return Promise.resolve(false);}
 }
 window.spReport = report;
 window.addEventListener('error', e => { if(e instanceof ErrorEvent) report('javascript',{type:['Error','TypeError','RangeError','ReferenceError','SyntaxError','SecurityError','NotSupportedError','AbortError'].includes(e.error?.name)?e.error.name:'Error',line:e.lineno,column:e.colno},window.spLastParams); });
 window.addEventListener('unhandledrejection', e => report('promise',{type:e.reason instanceof TypeError?'TypeError':'UnhandledRejection'},window.spLastParams));
})();

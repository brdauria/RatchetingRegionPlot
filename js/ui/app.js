import {solve} from '../math/solver.js';
import {expandRegimeParameters,validateModelParameters} from '../math/parameters.js';
import {checkGridLimits,checkSweepLimits,validateLimits} from '../math/limits.js';
import {createDebouncedAction} from './auto-update.js';
import {model} from './state.js';
import {$,format} from './utils.js';
import {loadConfig} from './config.js';
import {setupPresets} from './presets.js';
import {createDraftStorage} from './persistence.js';
import {drawAll,drawRateSlices,drawSweep} from './charts.js';
import {saveBlob,downloadCSV,exportImages} from './exports.js';

'use strict';
let names=[];
let appConfig=null;
let worker=null,jobId=0,activeTab='regions';
let state='idle',presetControls=null,draftStore=null;
let autoDebounce=null,activeSignature=null,activeKind=null,lastSolvedKey=null,lastSweepKey=null;
function renderStatus(message,kind=''){const s=$('status');s.textContent=message;s.className='notice '+kind;}
function populate(p,{triggerAuto=true}={}){for(const k of names)$(k).value=p[k];if(triggerAuto)parameterChanged();}
function computationLimits(){return appConfig.computation.limits;}
function keyFor(p){return JSON.stringify(p);}
function autoEnabled(){return !!$('autoUpdate')?.checked;}
function persistNow() {
  if(!draftStore)return;
  const parameters=Object.fromEntries(names.map(name=>[name,$(name).value]));
  const sweep=Object.fromEntries(['sweepLo','sweepHi','sweepN','sweepRegime'].map(name=>[name,$(name).value]));
  draftStore.save({version:1,parameters,sweep,autoUpdate:autoEnabled(),viewX:$('viewX').value,overlapRegimes:$('overlapRegimes').checked});
}
function parameterChanged(){
  persistNow();
  if(autoEnabled() && autoDebounce){
    autoDebounce.schedule();
    renderStatus('Waiting for edits to finish…');
  }
}
function abandonRunning(){
  ++jobId;stopWorker();setBusy(false);activeSignature=null;activeKind=null;
}
function readParams() {
  let p={};for(const k of names) p[k]=Number($(k).value);
  if(names.some(k=>!Number.isFinite(p[k])||$(k).value.trim()===''))throw Error('All numerical fields must contain finite numbers.');
  validateModelParameters(p);
  if(p.cmin<0||p.cmax<=p.cmin)throw Error('Require 0 ≤ c̲ < c̄.');
  if(p.dx<=0||p.dc<=0||p.xmax<=0)throw Error('Grid steps and xₘₐₓ must be positive.');
  checkGridLimits(p,computationLimits());
  if((p.cmax-p.cmin)/p.dc<.5)throw Error('Δc is larger than the dividend rate range.');
  return p;
}
function setBusy(on){state=on?'busy':'idle';$('runBtn').disabled=on;$('sweepBtn').disabled=on;$('cancelBtn').hidden=!on;$('progressArea').hidden=!on;$('progressFill').style.width='0%';}
// Fall back to the main thread when Worker creation is blocked.
// Sweeps yield between samples so that progress and cancellation stay responsive.
function runLocally(kind, p, extra, id, signature, note='') {
  stopWorker();
  renderStatus(note || (kind==='sweep' ? 'Computing parameter sweep locally…' : 'Computing in this browser…'));
  $('progressText').textContent='Computing…';
  if(kind==='solve') {
    setTimeout(()=>{
      if(id!==jobId) return;
      try {
        const result=solve(p,undefined,computationLimits());
        if(id===jobId) finish(kind,result,signature);
      } catch(error) { if(id===jobId) fail(error.message || String(error)); }
      finally { if(id===jobId) {setBusy(false);activeSignature=null;activeKind=null;} }
    },35);
    return;
  }
  let m=0;
  const rows=[];
  function nextSweepSample() {
    if(id!==jobId) return;
    try {
      const q2=extra.lo+(extra.hi-extra.lo)*m/(extra.n-1);
      const s=solve({...p,q2},undefined,computationLimits());
      rows.push({q2,c:s.levels.map(l=>l.c),counts1:s.levels.map(l=>l.b1.length),counts2:s.levels.map(l=>l.b2.length)});
      m++;
      $('progressFill').style.width=Math.round(m/extra.n*100)+'%';
      $('progressText').textContent=`${m} / ${extra.n} parameter samples`;
      if(m<extra.n) setTimeout(nextSweepSample,0);
      else {finish(kind,{rows,params:p,lo:extra.lo,hi:extra.hi,n:extra.n},signature);setBusy(false);activeSignature=null;activeKind=null;}
    }catch(error){fail(error.message || String(error));setBusy(false);activeSignature=null;activeKind=null;}
  }
  setTimeout(nextSweepSample,35);
}
function runOnWorker(kind,extra={},options={}) {
  if(!options.auto)autoDebounce?.cancel();
  let p;try{p=readParams();}catch(e){renderStatus(e.message,'error');return;}
  if(kind==='sweep') {
    const lo=Number($('sweepLo').value),hi=Number($('sweepHi').value),n=Number($('sweepN').value);
    if(!(lo>0&&hi>lo)) {renderStatus('Choose a positive q₂₁ interval, with the upper endpoint larger than the lower.','error');return;}
    try {checkSweepLimits(p,n,computationLimits());}
    catch(error){renderStatus(error.message,'error');return;}
    extra={lo,hi,n};
  }
  const signature=kind==='solve'?keyFor(p):keyFor({params:p,sweep:extra});
  if(state==='busy' && activeSignature===signature && activeKind===kind) {
    return; // The requested parameters are already being calculated.
  }
  if(state==='busy') {
    if(!options.auto)return; // Manual buttons are disabled while running.
    abandonRunning(); // Only after the debounce delay has expired.
  }
  const cached=kind==='solve'
    ? !!model.solution && signature===lastSolvedKey
    : !!model.sweepResult && signature===lastSweepKey;
  if(cached) {
    renderStatus('Parameters unchanged.','success');
    if(kind==='solve')drawAll();else drawSweep();
    return;
  }
  const id=++jobId;activeSignature=signature;activeKind=kind;setBusy(true);
  renderStatus(kind==='sweep'?'Computing the parameter sweep…':'Solving the coupled obstacle equations…');
  // Use the main-thread fallback when workers or HTTP modules are unavailable.
  if(!/^https?:$/.test(location.protocol) || !window.Worker) {
    runLocally(kind,p,extra,id,signature);
    return;
  }
  try {
    worker=new Worker(new URL('../math/worker.js', import.meta.url), {type:'module'});
    worker.onmessage=e=>{
      if(e.data.id!==id||id!==jobId)return;
      if(e.data.type==='progress'){
        $('progressFill').style.width=Math.round(e.data.fraction*100)+'%';
        $('progressText').textContent=Math.round(e.data.fraction*100)+'% complete';
      }else if(e.data.type==='error'){
        fail(e.data.message);stopWorker();setBusy(false);activeSignature=null;activeKind=null;
      } else if(e.data.type==='done'){
        finish(kind,e.data.result,signature);stopWorker();setBusy(false);activeSignature=null;activeKind=null;
      }
    };
    worker.onerror=e=>{
      if(id!==jobId)return;
      if(e.preventDefault)e.preventDefault();
      runLocally(kind,p,extra,id,signature,'Background worker unavailable; computing in this browser instead.');
    };
    worker.onmessageerror=()=>{
      if(id!==jobId)return;
      runLocally(kind,p,extra,id,signature,'Background worker message blocked; computing locally instead.');
    };
    worker.postMessage({id,kind,params:p,...extra,limits:computationLimits()});
  } catch(error){
    runLocally(kind,p,extra,id,signature,'Background worker blocked; computing in this browser instead.');
  }
}
function stopWorker(){if(worker){worker.terminate();worker=null;}}
function fail(message){renderStatus(message,'error');}
function finish(kind,result,signature){
  if(kind==='solve'){
    lastSolvedKey=signature;
    model.solution=result;
    const s=result;
    $('metricGrid').textContent=`${s.nC+1} × ${s.nX+1}`;
    $('metricBands').textContent=`${s.summary.maxBands1} / ${s.summary.maxBands2}`;
    $('metricResidual').textContent=s.worstResidual.toExponential(2);
    $('bandCount1').textContent=`max. ${s.summary.maxBands1} ${s.summary.maxBands1===1?'band':'bands'}`;
    $('bandCount2').textContent=`max. ${s.summary.maxBands2} ${s.summary.maxBands2===1?'band':'bands'}`;
    $('sliceSlider').max=String(s.nC-1);$('sliceSlider').value=String(Math.round(s.nC*.72));
    $('sliceMin').textContent=format(s.params.cmin,4);$('sliceMax').textContent=format(s.params.cmax-s.dc,4);
    let risk=s.levels.some(l=>l.b1.some(b=>b[1]>=s.xmax-4*s.dx)||l.b2.some(b=>b[1]>=s.xmax-4*s.dx));
    const w=$('boundaryWarning');w.hidden=!risk;w.textContent='A continuation band reaches the right edge. Increase xₘₐₓ and recompute.';
    renderStatus(`Computed ${s.nC} lower rate levels. Effective Δc=${format(s.dc,6)}, Δx=${format(s.dx,6)}; max residual ${s.worstResidual.toExponential(2)}.`, 'success');
    drawAll();
  } else {
    lastSweepKey=signature;
    model.sweepResult=result;$('sweepCSV').disabled=false;
    renderStatus(`Sweep complete: ${result.rows.length} parameter samples.`, 'success');
    drawSweep();
  }
}
async function init(){
  try {
    appConfig=await loadConfig();
    names=Object.keys(appConfig.defaults);
    validateLimits(appConfig.computation?.limits);
    $('sweepN').max=String(appConfig.computation.limits.maxSweepSamples);
    populate(appConfig.defaults,{triggerAuto:false});
    presetControls=setupPresets(appConfig.presets,{keys:names,populate,readParams,saveBlob,notify:renderStatus,autoEnabled});
    const sweep=appConfig.sweep;
    if(sweep){ $('sweepLo').value=sweep.from; $('sweepHi').value=sweep.to; $('sweepN').value=sweep.samples; $('sweepRegime').value=String(sweep.regime); }
    const autoSettings=appConfig.computation.autoUpdate;
    if(typeof autoSettings.enabled!=='boolean')throw new Error('computation.autoUpdate.enabled must be a boolean.');
    autoDebounce=createDebouncedAction(()=>runOnWorker('solve',{}, {auto:true}),autoSettings.debounceMs);
    $('autoUpdate').checked=autoSettings.enabled;
    $('autoDelayLabel').textContent=`${autoSettings.debounceMs/1000} s`;
    if(appConfig.view?.maxX) $('viewX').value=String(appConfig.view.maxX);
    // Recover even partially edited inputs; saving happens on every keystroke.
    draftStore=createDraftStorage(appConfig.computation.persistence);
    const draft=draftStore.load();
    if(draft?.parameters) {
      const parameters=expandRegimeParameters(draft.parameters);
      for(const key of names)if(typeof parameters[key]==='string')$(key).value=parameters[key];
      for(const key of ['sweepLo','sweepHi','sweepN','sweepRegime'])
        if(typeof draft.sweep?.[key]==='string')$(key).value=draft.sweep[key];
      if(typeof draft.autoUpdate==='boolean')$('autoUpdate').checked=draft.autoUpdate;
      if(typeof draft.overlapRegimes==='boolean')$('overlapRegimes').checked=draft.overlapRegimes;
      if(typeof draft.viewX==='string' && [...$('viewX').options].some(o=>o.value===draft.viewX))
        $('viewX').value=draft.viewX;
    }
  } catch(error) {renderStatus(error.message,'error'); return;}
  const query=new URLSearchParams(location.search);if(query.has('p')){try{let p=expandRegimeParameters(JSON.parse(decodeURIComponent(query.get('p'))));if(names.every(k=>Number.isFinite(p[k])))populate(p,{triggerAuto:false});}catch(e){}}
  document.querySelectorAll('.tab').forEach(btn=>btn.addEventListener('click',()=>{
    document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b===btn));
    document.querySelectorAll('.tab-panel').forEach(s=>s.classList.toggle('active',s.id==='tab-'+btn.dataset.tab));
    activeTab=btn.dataset.tab;requestAnimationFrame(drawAll);
    // The Method panel is hidden on initial load; refresh its formulas when revealed.
    if (activeTab==='about' && typeof window.MathJax?.typesetPromise==='function') {
      window.MathJax.typesetPromise([document.getElementById('tab-about')]).catch(err=>console.warn('MathJax:',err));
    }
  }));
  for(const name of names){
    $(name).addEventListener('input',parameterChanged);
    $(name).addEventListener('change',parameterChanged);
  }
  $('autoUpdate').addEventListener('change',()=>{
    persistNow();
    if(autoEnabled())parameterChanged();
    else {autoDebounce?.cancel();renderStatus('Auto-update off.');}
  });
  $('runBtn').addEventListener('click',()=>runOnWorker('solve'));
  $('sweepBtn').addEventListener('click',()=>runOnWorker('sweep'));
  $('cancelBtn').addEventListener('click',()=>{autoDebounce?.cancel();abandonRunning();renderStatus('Calculation cancelled.');});
  $('sliceSlider').addEventListener('input',()=>{if(model.solution){$('sliceLabel').textContent=format(model.solution.levels[Number($('sliceSlider').value)].c,5);drawRateSlices();}});
  $('pinBtn').addEventListener('click',()=>{if(model.solution){model.pinned=model.solution;$('showReference').checked=true;drawAll();renderStatus('Current solution pinned.','success');}});
  $('showReference').addEventListener('change',drawAll);
  $('overlapRegimes').addEventListener('change',()=>{persistNow();drawAll();});
  $('viewX').addEventListener('change',()=>{persistNow();drawAll();});
  $('downloadImage').addEventListener('click',exportImages);
  $('downloadBands').addEventListener('click',()=>downloadCSV('bands'));
  $('downloadGrid').addEventListener('click',()=>downloadCSV('grid'));
  $('sweepCSV').addEventListener('click',()=>{if(!model.sweepResult)return;const out=['q21,rate,regime1_bands,regime2_bands'];for(const row of model.sweepResult.rows)for(let k=0;k<row.c.length;k++)out.push(`${row.q2},${row.c[k]},${row.counts1[k]},${row.counts2[k]}`);saveBlob(out.join('\n'),'text/csv','ratcheting_q21_sweep.csv');});
  $('sweepRegime').addEventListener('change',drawSweep);
  // Preserve unsaved settings on refresh, including mid-edit and during a sweep.
  for(const key of ['sweepLo','sweepHi','sweepN','sweepRegime']) {
    $(key).addEventListener('input',persistNow);
    $(key).addEventListener('change',persistNow);
  }
  window.addEventListener('pagehide',persistNow);
  persistNow();
  let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(drawAll,150);});
  runOnWorker('solve');
}
window.addEventListener('DOMContentLoaded',init);

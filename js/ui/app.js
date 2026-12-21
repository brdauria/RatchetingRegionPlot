import {solve} from '../math/solver.js';
import {expandRegimeParameters,validateModelParameters} from '../math/parameters.js';
import {checkGridLimits,checkSweepLimits,validateLimits} from '../math/limits.js';
import {createDebouncedAction} from './auto-update.js';
import {model} from './state.js';
import {$,format} from './utils.js';
import {loadConfig} from './config.js';
import {setupPresets} from './presets.js';
import {createDraftStorage} from './persistence.js';
import {drawAll,drawSweep} from './charts.js';
import {saveBlob,downloadCSV,exportImages,exportPDF,exportTikz,exportDAT,exportCurvatureTikz,exportCurvatureDAT} from './exports.js';

'use strict';
const rangeKeys=['one','two','combined'];
const rangeId=(key,prefix='viewX')=>prefix+key;
function setRange(key,value){
  for(const prefix of ['viewX','sliceViewX'])$(rangeId(key,prefix)).value=value;
}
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
  draftStore.save({version:1,parameters,sweep,autoUpdate:autoEnabled(),regionRanges:Object.fromEntries(rangeKeys.map(key=>[key,$(rangeId(key)).value])),
    curvatureRange:{from:$('curvatureFromX').value,to:$('curvatureToX').value},overlapRegimes:$('overlapRegimes').checked,
    contours:{enabled:$('showContours').checked,scale:$('contourScale').value,count:$('contourCount').value,first:$('contourFirst').value,step:$('contourStep').value,first2:$('contourFirst2').value,step2:$('contourStep2').value}});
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
        const result=solve(p,undefined,computationLimits(),{compact:true});
        if(id===jobId) finish(kind,result,signature);
      } catch(error) { if(id===jobId) fail(error.message || String(error)); }
      finally { if(id===jobId) {setBusy(false);activeSignature=null;activeKind=null;} }
    },35);
    return;
  }
  let m=0,unverifiedTails=0;
  const rows=[];
  const limits=computationLimits();
  const sweepLimits={...limits,maxGridCells:Math.min(limits.maxGridCells,Math.floor(limits.maxSweepWork/extra.n))};
  function nextSweepSample() {
    if(id!==jobId) return;
    try {
      const q2=extra.lo+(extra.hi-extra.lo)*m/(extra.n-1);
      const s=solve({...p,q2},undefined,sweepLimits,{compact:true});
      if(s.tailCertifiedAt===null)unverifiedTails++;
      rows.push({q2,c:s.levels.map(l=>l.c),counts1:s.levels.map(l=>l.b1.length),counts2:s.levels.map(l=>l.b2.length)});
      m++;
      $('progressFill').style.width=Math.round(m/extra.n*100)+'%';
      $('progressText').textContent=`${m} / ${extra.n} parameter samples`;
      if(m<extra.n) setTimeout(nextSweepSample,0);
      else {finish(kind,{rows,params:p,lo:extra.lo,hi:extra.hi,n:extra.n,unverifiedTails},signature);setBusy(false);activeSignature=null;activeKind=null;}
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
    $('metricGrid').textContent=`${s.nC} × ${s.solveNX+1}`;
    $('metricBands').textContent=`${s.summary.maxBands1} / ${s.summary.maxBands2}`;
    $('metricResidual').textContent=s.worstResidual.toExponential(2);
    $('bandCount1').textContent=`max. ${s.summary.maxBands1} ${s.summary.maxBands1===1?'band':'bands'}`;
    $('bandCount2').textContent=`max. ${s.summary.maxBands2} ${s.summary.maxBands2===1?'band':'bands'}`;
    const level=String(Math.min(s.nC-1,Math.round(s.nC*.72)));
    $('sliceSlider').max=String(s.nC-1);$('sliceSlider').value=level;
    $('sliceMin').textContent=format(s.params.cmin,4);$('sliceMax').textContent=format(s.params.cmax-s.dc,4);
    $('curvatureSlider').max=String(s.nC);$('curvatureSlider').value=level;$('curvatureSlider').disabled=false;
    $('curvatureMin').textContent=format(s.params.cmin,4);$('curvatureMax').textContent=format(s.params.cmax,4);
    $('curvatureToX').placeholder=String(s.xmax);
    const verified=Number.isFinite(s.tailCertifiedAt);
    const warning=$('boundaryWarning');
    warning.hidden=verified;
    warning.textContent='The solver could not verify the right tail within the grid limits. Values may depend on where the solve stops. Try a coarser Δx or raise the grid limits.';
    const extent=s.automaticExtension?` Internal grid extended to x=${format(s.solveMaxX,4)}.`:'';
    const tail=verified?` Tail verified on this grid from x=${format(s.tailCertifiedAt,4)}.`:
      ' Right tail unverified within grid limits.';
    renderStatus(`Computed ${s.nC} lower rate levels. Effective Δc=${format(s.dc,6)}, Δx=${format(s.dx,6)}.${extent}${tail}`,
      verified?'success':'warning');
    drawAll();
  } else {
    lastSweepKey=signature;
    model.sweepResult=result;$('sweepCSV').disabled=false;
    const tailWarning=result.unverifiedTails?` Right tail unverified for ${result.unverifiedTails} samples.`:'';
    renderStatus(`Sweep complete: ${result.rows.length} parameter samples.${tailWarning}`,
      tailWarning?'warning':'success');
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
      if(typeof draft.contours?.enabled==='boolean')$('showContours').checked=draft.contours.enabled;
      if(['linear','log'].includes(draft.contours?.scale))$('contourScale').value=draft.contours.scale;
      for(const [key,id] of [['count','contourCount'],['first','contourFirst'],['step','contourStep'],['first2','contourFirst2'],['step2','contourStep2']])
        if(typeof draft.contours?.[key]==='string')$(id).value=draft.contours[key];
      // The obsolete shared range (often 30) must not override the new automatic ranges.
      for(const key of rangeKeys)if(typeof draft.regionRanges?.[key]==='string')setRange(key,draft.regionRanges[key]);
      if(typeof draft.curvatureRange?.from==='string')$('curvatureFromX').value=draft.curvatureRange.from;
      if(typeof draft.curvatureRange?.to==='string')$('curvatureToX').value=draft.curvatureRange.to;
      else if(Number(draft.curvatureViewX)>0)$('curvatureToX').value=draft.curvatureViewX;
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
  $('sliceSlider').addEventListener('input',()=>{
    if(!model.solution)return;
    $('curvatureSlider').value=$('sliceSlider').value;
    drawAll();
  });
  $('curvatureSlider').addEventListener('input',()=>{
    if(!model.solution)return;
    $('sliceSlider').value=String(Math.min(Number($('curvatureSlider').value),model.solution.nC-1));
    drawAll();
  });
  $('pinBtn').addEventListener('click',()=>{if(model.solution){model.pinned=model.solution;$('showReference').checked=true;drawAll();renderStatus('Current solution pinned.','success');}});
  $('showReference').addEventListener('change',drawAll);
  $('overlapRegimes').addEventListener('change',()=>{persistNow();drawAll();});
  for(const field of document.querySelectorAll('[data-range-key]')){
    field.addEventListener('change',()=>{
      setRange(field.dataset.rangeKey,field.value);persistNow();drawAll();
    });
  }
  for(const button of document.querySelectorAll('[data-range-auto]'))button.addEventListener('click',()=>{
    setRange(button.dataset.rangeAuto,'');persistNow();drawAll();
  });
  for(const button of document.querySelectorAll('[data-range-full]'))button.addEventListener('click',()=>{
    const max=model.solution?.xmax??Number($('xmax').value);
    if(Number.isFinite(max)&&max>0){setRange(button.dataset.rangeFull,String(max));persistNow();drawAll();}
  });
  for(const id of ['showContours','contourScale','contourCount','contourFirst','contourStep','contourFirst2','contourStep2'])
    $(id).addEventListener('change',()=>{persistNow();drawAll();});
  for(const field of ['curvatureFromX','curvatureToX'])
    $(field).addEventListener('input',()=>{persistNow();drawAll();});
  $('curvatureReset').addEventListener('click',()=>{
    $('curvatureFromX').value='0';$('curvatureToX').value='';
    persistNow();drawAll();
  });
  $('downloadImage').addEventListener('click',exportImages);
  $('downloadPDF').addEventListener('click',exportPDF);
  $('downloadTikz').addEventListener('click',exportTikz);
  $('downloadDAT').addEventListener('click',exportDAT);
  $('downloadCurvatureTikz').addEventListener('click',exportCurvatureTikz);
  $('downloadCurvatureDAT').addEventListener('click',exportCurvatureDAT);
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

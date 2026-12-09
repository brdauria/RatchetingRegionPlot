import {model} from './state.js';
import {$,format} from './utils.js';
import {gapAt,curvatureSlice} from '../math/solution-data.js';
import {valueGrid,visibleValueMax,contourLevels,contourPaths} from '../math/value-contours.js';
import {regionViewports} from './region-viewport.js';

// At 50% opacity opposite classifications would have the same mixed color.
// 60% preserves distinct colors for the two ways the regimes can disagree.
export const OVERLAY_OPACITY=.6;
export const OVERLAY_LEGEND=[
  {color:'#2c72ce',label:'Both continue'},
  {color:'#9c8a7f',label:'Only Regime 1 continues'},
  {color:'#768299',label:'Only Regime 2 continues'},
  {color:'#e69a4a',label:'Both act'}
];
export const CONTOUR_STYLES=[{color:'#004d40',name:'dark teal',dash:[]},{color:'#94135b',name:'magenta',dash:[5,4]}];
export function overlapEnabled(){return !!$('overlapRegimes')?.checked;}
function syncPlotLayout(){
  const overlap=overlapEnabled();
  const contours=$('showContours').checked;
  $('contourOptions').hidden=!contours;$('contourInfo').hidden=!contours;
  for(const id of ['contourStepLabel','contourStepLabel2'])$(id).textContent=$('contourScale').value==='log'?'Level ratio':'Step ΔV';
  $('contourLegend').hidden=!contours||!overlap;
  $('regionSeparate').hidden=overlap;$('regionOverlayPanel').hidden=!overlap;
  $('sliceSeparate').hidden=overlap;$('sliceOverlayPanel').hidden=!overlap;
  $('continuationLegend').hidden=overlap;$('actionLegend').hidden=overlap;
  $('overlapNote').hidden=!overlap;
  $('overlapControls').hidden=!$('tab-regions').classList.contains('active')&&!$('tab-slice').classList.contains('active');
  const legend=$('regionOverlayLegend');
  if(!legend.children.length)for(const {color,label} of OVERLAY_LEGEND){
    const item=document.createElement('span'),swatch=document.createElement('i'),text=document.createElement('span');
    swatch.className='swatch';swatch.style.background=color;text.textContent=label;
    item.appendChild(swatch);item.appendChild(text);legend.appendChild(item);
  }
}

function setupCanvas(id,height=360){
  const el=$(id);const W=Math.max(230,Math.round(el.getBoundingClientRect().width));const dpr=Math.min(window.devicePixelRatio||1,2);
  el.width=Math.round(W*dpr);el.height=Math.round(height*dpr);el.style.height=height+'px';
  const ctx=el.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,height);
  return {ctx,W,H:height,dpr,left:47,right:W-14,top:15,bottom:height-39};
}
function axes(fig,xmax,ymin,ymax,xTitle,yTitle,{xmin=0,formatX=x=>format(x,1),formatY=y=>format(y,3)}={}){
  const {ctx,left,right,top,bottom}=fig;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,fig.W,fig.H);
  ctx.strokeStyle='#d8e1eb';ctx.lineWidth=1;ctx.strokeRect(left,top,right-left,bottom-top);
  ctx.fillStyle='#76859a';ctx.font='11px Arial';
  for(let i=0;i<=5;i++){
    const x=left+(right-left)*i/5,y=bottom-(bottom-top)*i/5;
    ctx.textAlign='center';ctx.fillText(formatX(xmin+(xmax-xmin)*i/5),x,bottom+17);
    ctx.textAlign='right';ctx.fillText(formatY(ymin+(ymax-ymin)*i/5),left-6,y+4);
  }
  ctx.textAlign='center';ctx.fillText(xTitle,(left+right)/2,fig.H-5);
  ctx.save();ctx.translate(11,(top+bottom)/2);ctx.rotate(-Math.PI/2);ctx.fillText(yTitle,0,0);ctx.restore();
}
function currentViewports(){
  const keys=['one','two','combined'];
  const settings=Object.fromEntries(keys.map(key=>[key,$('viewX'+key).value]));
  const views=regionViewports(model.solution,settings);
  for(const key of keys){
    const {max,message}=views[key];
    for(const prefix of ['viewX','sliceViewX']){
      const info=$(prefix+key+'Info');
      if(info)info.textContent=`Showing 0 to ${format(max,6)}${settings[key]===''?' (Auto)':''}. ${message}`.trim();
    }
  }
  return views;
}
function viewMaxX(regime,views=currentViewports()){
  return views[regime===1?'one':regime===2?'two':'combined'].max;
}
function drawRegion(id,regime){
  if(!model.solution)return;
  const fig=setupCanvas(id),views=currentViewports();
  const vMax=viewMaxX(regime,views);
  axes(fig,vMax,model.solution.params.cmin,model.solution.params.cmax,'surplus  x','rate  c');
  paintRegion(fig,regime,vMax);drawPinnedRegion(fig,regime,vMax);drawValueContours(fig,[regime],views);
}
function paintRegion(fig,regime,vMax){
  const {ctx,left,right,top,bottom}=fig;
  const stepX=(right-left)*model.solution.dx/vMax,stepY=(bottom-top)/model.solution.nC;
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  ctx.fillStyle='#e69a4a';ctx.fillRect(left,top,right-left,bottom-top);
  ctx.fillStyle='#2c72ce';
  for(let k=0;k<model.solution.nC;k++){
    const segments=model.solution.levels[k]['segments'+regime];
    // Align cell edges with device pixels to avoid seams between rate rows.
    const y=Math.round((bottom-(k+1)*stepY)*fig.dpr)/fig.dpr;
    const yEnd=Math.round((bottom-k*stepY)*fig.dpr)/fig.dpr;
    for(const [first,last] of segments){
      const x=Math.round((left+(first-.5)*stepX)*fig.dpr)/fig.dpr;
      if(x>=right)break;
      const xEnd=Math.round((left+(last+.5)*stepX)*fig.dpr)/fig.dpr;
      ctx.fillRect(x,y,xEnd-x,yEnd-y);
    }
  }
  ctx.restore();
}
function drawPinnedRegion(fig,regime,vMax){
  const {ctx,left,right,top,bottom}=fig,stepY=(bottom-top)/model.solution.nC;
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  // Boundaries from the pinned solution.
  if(model.pinned && $('showReference').checked) {
    ctx.strokeStyle='rgba(252,252,252,.95)';ctx.lineWidth=1.65;ctx.setLineDash([3,3]);
    for(let k=0;k<model.solution.nC;k++) {
      const c=model.solution.levels[k].c;
      const index=Math.max(0,Math.min(model.pinned.nC-1,Math.round((c-model.pinned.params.cmin)/model.pinned.dc)));
      const seg=regime===1?model.pinned.levels[index].b1:model.pinned.levels[index].b2;
      const y=bottom-(k+.5)*stepY;
      for(const b of seg)for(const x of b){const px=left+(x/vMax)*(right-left);if(px>left&&px<right){ctx.beginPath();ctx.moveTo(px,y-stepY*.45);ctx.lineTo(px,y+stepY*.45);ctx.stroke();}}
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
}
function drawRegionOverlay(id='mapOverlay'){
  if(!model.solution)return;
  const fig=setupCanvas(id),canvas=$(id),views=currentViewports(),vMax=viewMaxX(null,views);
  axes(fig,vMax,model.solution.params.cmin,model.solution.params.cmax,'surplus  x','rate  c');
  paintRegion(fig,1,vMax);
  // Composite the complete second map once. Applying alpha to individual
  // orange/blue rectangles would blend the top map with itself as well.
  const layer=document.createElement('canvas');
  layer.width=canvas.width;layer.height=canvas.height;
  const ctx=layer.getContext('2d');ctx.setTransform(fig.dpr,0,0,fig.dpr,0,0);
  paintRegion({...fig,ctx},2,vMax);
  fig.ctx.save();fig.ctx.globalAlpha=OVERLAY_OPACITY;
  fig.ctx.drawImage(layer,0,0,fig.W,fig.H);fig.ctx.restore();
  drawPinnedRegion(fig,1,vMax);drawPinnedRegion(fig,2,vMax);drawValueContours(fig,[1,2],views);
}
// Cache geometry for the current solution and level settings. Toggling regime
// overlap, pinning or resizing does not require reconstructing or solving again.
const contourCache=new WeakMap();
const contourNumber=v=>Number(v.toPrecision(5)).toString();
function currentContours(views,combined){
  if(!$('showContours').checked||!model.solution)return null;
  const solution=model.solution,info=$('contourInfo');
  const fields=['contourCount','contourFirst','contourStep','contourFirst2','contourStep2'];
  const rightIndices=[1,2].map(regime=>Math.min(solution.nX,viewMaxX(combined?null:regime,views)/solution.dx));
  const key=JSON.stringify([rightIndices,$('contourScale').value,...fields.map(id=>$(id).value)]);
  try{
    if($('contourCount').validity.badInput)throw Error('Enter a valid contour count.');
    let cached=contourCache.get(solution);
    if(cached?.key!==key){
      const scale=$('contourScale').value,count=Number($('contourCount').value);
      // Each regime gets its own visible value range, including the fractional
      // grid cell at the viewport edge. No solver rerun is necessary.
      const states=[1,2].map(regime=>{
        const suffix=regime===1?'':'2',rightIndex=rightIndices[regime-1];
        const first=$('contourFirst'+suffix),step=$('contourStep'+suffix);
        try{
          if(first.validity.badInput||step.validity.badInput)throw Error('Enter valid numeric settings.');
          const rows=valueGrid(solution,regime,Math.ceil(rightIndex));
          const max=visibleValueMax(rows,rightIndex);
          const levels=contourLevels(max,{scale,count,first:first.value===''?null:Number(first.value),step:step.value===''?null:Number(step.value)});
          return {max,levels,paths:levels.map(level=>({level,paths:contourPaths(rows,level)}))};
        }catch(error){return {levels:[],paths:[],error:error.message};}
      });
      cached={key,states};contourCache.set(solution,cached);
    }
    info.textContent=cached.states.map(({max,levels,error},i)=>{
      const prefix=`Regime ${i+1}: `;
      if(error)return prefix+error;
      if(!levels.length)return prefix+'No positive contour levels below the visible maximum.';
      const spacing=levels.length>1?($('contourScale').value==='log'
        ?'ratio '+contourNumber(levels[1]/levels[0]):'ΔV = '+contourNumber(levels[1]-levels[0])):'';
      return `${prefix}${levels.length} levels (visible max ${contourNumber(max)}${spacing?', '+spacing:''}): ${levels.map(contourNumber).join(', ')}.`;
    }).join(' ')+' Automatic levels follow the visible domain; explicit steps may yield fewer levels.';
    return cached;
  }catch(error){info.textContent=error.message;return null;}
}
function drawValueContours(fig,regimes,views){
  const combined=regimes.length>1;
  const data=currentContours(views,combined);if(!data)return;
  const {ctx,left,right,top,bottom}=fig,solution=model.solution;
  const xScale=(right-left)*solution.dx/viewMaxX(combined?null:regimes[0],views),yScale=(bottom-top)/solution.nC;
  const placed=[],labelGroups=[];
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const regime of regimes){
    const {color,dash}=CONTOUR_STYLES[regime-1];
    const dashed=regimes.length>1&&dash.length>0;
    const candidates=[];
    ctx.setLineDash(dashed?dash:[]);
    for(const {level,paths} of data.states[regime-1].paths){
      ctx.beginPath();
      for(const path of paths){
        path.forEach(([j,k],i)=>{const x=left+j*xScale,y=bottom-k*yScale;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
        // Try labels at several heights, away from edges and other labels.
        for(const t of dashed?[.70,.85,.55,.35,.15]:[.30,.15,.45,.65,.85]){
          const [j,k]=path[Math.round(t*(path.length-1))];
          candidates.push({level,x:left+j*xScale,y:bottom-k*yScale});
        }
      }
      ctx.strokeStyle='rgba(255,255,255,.82)';ctx.lineWidth=2.7;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke();
    }
    labelGroups.push({color,candidates});
  }
  ctx.setLineDash([]);ctx.font='10px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
  for(const {color,candidates} of labelGroups){
    const labeled=new Set();
    for(const {level,x,y} of candidates){
      if(labeled.has(level))continue;
      const label=contourNumber(level),w=ctx.measureText(label).width+6,h=13;
      const rect=[x-w/2,y-h/2,x+w/2,y+h/2];
      if(rect[0]<left+2||rect[2]>right-2||rect[1]<top+2||rect[3]>bottom-2)continue;
      if(placed.some(r=>rect[0]<r[2]+3&&rect[2]>r[0]-3&&rect[1]<r[3]+3&&rect[3]>r[1]-3))continue;
      ctx.fillStyle='rgba(255,255,255,.92)';ctx.fillRect(rect[0],rect[1],w,h);
      ctx.fillStyle=color;ctx.fillText(label,x,y);
      placed.push(rect);labeled.add(level);
    }
  }
  ctx.restore();
}
function drawSlice(id,regime){
  if(!model.solution)return;
  const fig=setupCanvas(id,320);const {ctx,left,right,top,bottom}=fig;
  const row=model.solution.levels[Number($('sliceSlider').value)],vMax=viewMaxX(regime);
  const last=Math.min(model.solution.nX,Math.ceil(vMax/model.solution.dx));
  let max=0;
  for(let j=0;j<=last;j++)max=Math.max(max,gapAt(row,regime,j));
  max=max>0?max*1.08:1;
  axes(fig,vMax,0,max,'surplus  x','normalized gap');
  const xScale=(right-left)*model.solution.dx/vMax, yScale=(bottom-top)/max;
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  ctx.strokeStyle='#2267c6';ctx.lineWidth=1.7;ctx.beginPath();
  for(let j=0;j<=last;j++){
    const x=left+j*xScale,y=bottom-gapAt(row,regime,j)*yScale;
    if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  } ctx.stroke();
  ctx.fillStyle='rgba(43,114,206,.12)';ctx.lineTo(right,bottom);ctx.lineTo(left,bottom);ctx.fill();
  ctx.restore();
  const bands=regime===1?row.b1:row.b2;
  const txt=bands.length?bands.map(([a,b])=>`(${format(a,2)}, ${format(b,2)})`).join(' ∪ '):'No continuation interval';
  $('sliceBands'+regime).textContent='Continuation: '+txt;
  $('sliceCount'+regime).textContent=`${bands.length} ${bands.length===1?'band':'bands'}`;
}
function drawSliceOverlay(){
  if(!model.solution)return;
  const fig=setupCanvas('sliceOverlay',320),{ctx,left,right,top,bottom}=fig;
  const row=model.solution.levels[Number($('sliceSlider').value)],vMax=viewMaxX(null);
  const last=Math.min(model.solution.nX,Math.ceil(vMax/model.solution.dx));
  let max=0;
  for(const regime of [1,2])for(let j=0;j<=last;j++)max=Math.max(max,gapAt(row,regime,j));
  max=max>0?max*1.08:1;
  axes(fig,vMax,0,max,'surplus  x','normalized gap');
  const xScale=(right-left)*model.solution.dx/vMax,yScale=(bottom-top)/max;
  for(const regime of [1,2]){
    ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
    ctx.globalAlpha=regime===1?1:OVERLAY_OPACITY;
    ctx.strokeStyle=regime===1?'#2267c6':'#a7400b';ctx.lineWidth=2.5;
    ctx.setLineDash(regime===1?[]:[6,3]);ctx.beginPath();
    for(let j=0;j<=last;j++){
      const x=left+j*xScale,y=bottom-gapAt(row,regime,j)*yScale;
      if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();ctx.restore();
    const bands=regime===1?row.b1:row.b2;
    const description=bands.length?bands.map(([a,b])=>`(${format(a,2)}, ${format(b,2)})`).join(' ∪ '):'No continuation interval';
    $('sliceOverlayBands'+regime).textContent=`Regime ${regime} continuation: ${description}`;
  }
}
function drawRateSlices(){if(overlapEnabled())drawSliceOverlay();else{drawSlice('slice1',1);drawSlice('slice2',2);}}

const curvatureCache=new WeakMap();
const curvatureViewport=new WeakMap();
function curvatureNumber(value,digits=5){
  if(value===0)return '0';
  return Math.abs(value)<10**(-digits)||Math.abs(value)>=1e4?value.toExponential(2):format(value,digits);
}
function readCurvatureViewport(solution){
  const from=$('curvatureFromX'),to=$('curvatureToX'),error=$('curvatureRangeError');
  const xmin=from.value===''?0:Number(from.value);
  const xmax=to.value===''?solution.xmax:Number(to.value);
  const valid=!from.validity.badInput&&!to.validity.badInput&&xmin>=0&&xmin<xmax&&xmax<=solution.xmax;
  error.hidden=valid;
  from.setAttribute('aria-invalid',String(!valid));
  to.setAttribute('aria-invalid',String(!valid));
  if(valid){
    const view={xmin,xmax};
    curvatureViewport.set(solution,view);
    return view;
  }
  error.textContent=`Choose a range between 0 and ${solution.xmax}, with From x below To x.`;
  return curvatureViewport.get(solution)??{xmin:0,xmax:solution.xmax};
}
function boundarySample(values,dx,boundaries,index,direction,view){
  const boundary=boundaries[index];
  const neighbor=boundaries[index+direction]??(direction<0?-Infinity:Infinity);
  const start=direction<0?Math.ceil(boundary/dx)-1:Math.floor(boundary/dx)+1;
  for(let j=start;j>=0&&j<values.length;j+=direction){
    const x=j*dx;
    if(x<view.xmin||x>view.xmax||direction*(x-neighbor)>=0||Math.abs(x-boundary)>3.01*dx)break;
    if(direction*(x-boundary)>0&&Number.isFinite(values[j]))return {x,value:values[j]};
  }
  return null;
}
function showBoundarySamples(regime,values,dx,boundaries,currentBoundaries,view){
  const container=$('curvatureSamples'+regime);
  container.replaceChildren();
  if(!boundaries.some(x=>x>=view.xmin&&x<=view.xmax))return;
  const table=document.createElement('table');
  table.createCaption().textContent='Nearest grid estimates within three surplus steps';
  const header=table.createTHead().insertRow();
  for(const label of ['Boundary x ≈','Left sample','Right sample']){
    const cell=document.createElement('th');
    cell.scope='col';cell.textContent=label;header.appendChild(cell);
  }
  const body=table.createTBody();
  boundaries.forEach((boundary,index)=>{
    if(boundary<view.xmin||boundary>view.xmax)return;
    const row=body.insertRow(),location=row.insertCell();
    location.textContent=curvatureNumber(boundary);
    if(!currentBoundaries.has(boundary)){
      const source=document.createElement('small');
      source.textContent='Higher rate';location.appendChild(source);
    }
    for(const direction of [-1,1]){
      const cell=row.insertCell();
      const sample=boundarySample(values,dx,boundaries,index,direction,view);
      cell.textContent=sample?curvatureNumber(sample.value):'—';
      if(sample){
        const x=document.createElement('small');
        x.textContent='x = '+curvatureNumber(sample.x);cell.appendChild(x);
      }
    }
  });
  container.appendChild(table);
}
function drawCurvatureCurve(regime,values,boundaries,currentBoundaries,view,atCap){
  const fig=setupCanvas('curvature'+regime,320);
  fig.left=66;
  const {ctx,left,right,top,bottom}=fig,dx=model.solution.dx,{xmin,xmax}=view;
  const span=xmax-xmin,tolerance=8*Number.EPSILON*Math.max(1,xmax);
  const first=Math.max(0,Math.ceil((xmin-tolerance)/dx));
  const last=Math.min(values.length-1,Math.floor((xmax+tolerance)/dx));
  let ymin=Infinity,ymax=-Infinity;
  for(let j=first;j<=last;j++)if(Number.isFinite(values[j])){
    ymin=Math.min(ymin,values[j]);ymax=Math.max(ymax,values[j]);
  }
  const hasSamples=Number.isFinite(ymin);
  if(hasSamples){
    const padding=.07*(ymax-ymin||Math.abs(ymax)||1);
    ymin-=padding;ymax+=padding;
  }else{
    ymin=-1;ymax=1;
  }
  const digits=Math.max(1,Math.min(15,1-Math.floor(Math.log10(span/5))));
  axes(fig,xmax,ymin,ymax,'surplus  x','∂²V / ∂x²',
    {xmin,formatX:x=>curvatureNumber(x,digits),formatY:y=>curvatureNumber(y,4)});
  const xPixel=x=>left+(right-left)*(x-xmin)/span,yPixel=y=>bottom-(bottom-top)*(y-ymin)/(ymax-ymin);
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  if(ymin<=0&&ymax>=0){
    ctx.strokeStyle='#d8e1eb';ctx.beginPath();
    ctx.moveTo(left,yPixel(0));ctx.lineTo(right,yPixel(0));ctx.stroke();
  }
  for(const boundary of boundaries)if(boundary>=xmin&&boundary<=xmax){
    const current=currentBoundaries.has(boundary);
    ctx.strokeStyle=current?'#a75417':'#8794a5';
    ctx.setLineDash(current?[4,4]:[2,3]);
    const x=xPixel(boundary);
    ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,bottom);ctx.stroke();
  }
  ctx.setLineDash([]);ctx.strokeStyle=regime===1?'#2267c6':'#a7400b';ctx.lineWidth=1.8;
  ctx.beginPath();
  const isolated=[];
  let connected=false;
  for(let j=first;j<=last;j++){
    const value=values[j];
    if(!Number.isFinite(value)){connected=false;continue;}
    const x=xPixel(j*dx),y=yPixel(value);
    if(connected)ctx.lineTo(x,y);
    else {
      ctx.moveTo(x,y);
      if(j===last||!Number.isFinite(values[j+1]))isolated.push([x,y]);
    }
    connected=true;
  }
  ctx.stroke();
  ctx.fillStyle=ctx.strokeStyle;
  for(const [x,y] of isolated){ctx.beginPath();ctx.arc(x,y,2,0,2*Math.PI);ctx.fill();}
  ctx.restore();
  const count=boundaries.filter(x=>x>=xmin&&x<=xmax).length;
  $('curvatureCount'+regime).textContent=!hasSamples?'No curvature samples in view':atCap?'Analytic fixed-rate value':
    count===0?'No boundary in view':count===1?'1 boundary in view':count+' boundaries in view';
  showBoundarySamples(regime,values,dx,boundaries,currentBoundaries,view);
}
function drawCurvature(){
  const solution=model.solution;
  if(!solution)return;
  const k=Number($('curvatureSlider').value),atCap=k===solution.nC;
  let cached=curvatureCache.get(solution);
  if(cached?.level!==k){
    cached={level:k,data:curvatureSlice(solution,k)};
    curvatureCache.set(solution,cached);
  }
  const curvatureData=cached.data;
  const view=readCurvatureViewport(solution);
  $('curvatureLabel').textContent=format(atCap?solution.params.cmax:solution.levels[k].c,5);
  $('curvatureNote').textContent=atCap
    ? 'The fixed-rate solution gives this curvature analytically at the maximum dividend rate.'
    : 'Dashed lines mark switching boundaries at the selected rate. Dotted lines mark boundaries inherited from higher rates. Refine both grid steps to check whether a jump persists.';
  for(const regime of [1,2]){
    const boundaries=curvatureData['boundaries'+regime];
    const currentBoundaries=new Set(curvatureData['currentBoundaries'+regime]??boundaries);
    drawCurvatureCurve(regime,curvatureData['curvature'+regime],boundaries,currentBoundaries,view,atCap);
  }
}
function drawAll(){
  syncPlotLayout();
  const tab=document.querySelector('.tab.active')?.dataset.tab;
  if(model.solution&&tab==='regions'){
    if(overlapEnabled())drawRegionOverlay();else{drawRegion('map1',1);drawRegion('map2',2);}
    $('referenceInfo').textContent=model.pinned?'Dashed white lines: pinned boundaries.':'';
  }else if(model.solution&&tab==='slice'){
    $('sliceLabel').textContent=format(model.solution.levels[Number($('sliceSlider').value)].c,5);
    drawRateSlices();
  }else if(tab==='curvature'){
    drawCurvature();
  }else if(model.sweepResult&&tab==='sweep'){
    drawSweep();
  }
}
function drawSweep(){if(!model.sweepResult)return;
  const fig=setupCanvas('sweepCanvas',425);const {ctx,left,right,top,bottom}=fig;
  const rows=model.sweepResult.rows,n=rows.length,levels=rows[0].c.length,p=model.sweepResult.params;
  const qLo=rows[0].q2,qHi=rows[n-1].q2;
  axes(fig,qHi,p.cmin,p.cmax,'transition rate  q₂₁','rate  c');
  // Replace default x tick labels with true transition intensities.
  ctx.fillStyle='#fff';ctx.fillRect(left,bottom+2,right-left,15);
  ctx.fillStyle='#74849a';ctx.font='10px Arial';ctx.textAlign='center';
  for(let z=0;z<=5;z++)ctx.fillText(format(qLo+(qHi-qLo)*z/5,5),left+(right-left)*z/5,bottom+14);
  const regime=Number($('sweepRegime').value);const colors=['#dce4f0','#79b0e5','#2c72ce','#153e7c'];
  for(let i=0;i<n;i++)for(let k=0;k<levels;k++){
    const count=regime===1?rows[i].counts1[k]:rows[i].counts2[k];
    ctx.fillStyle=colors[Math.min(count,3)];
    ctx.fillRect(left+(right-left)*i/n, bottom-(bottom-top)*(k+1)/levels,(right-left)/n+.45,(bottom-top)/levels+.4);
  }
  ctx.fillStyle='#42566f';ctx.textAlign='left';ctx.font='11px Arial';
  ctx.fillText('0',left+6,top+14);ctx.fillText('1',left+29,top+14);ctx.fillText('2',left+52,top+14);ctx.fillText('3+',left+75,top+14);
  for(let i=0;i<4;i++){ctx.fillStyle=colors[i];ctx.fillRect(left+1+i*23,top+1,17,4);}
}

export {currentViewports,currentContours,drawAll,drawSlice,drawRateSlices,drawRegion,drawRegionOverlay,drawSweep,drawCurvature};

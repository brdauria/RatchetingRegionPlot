import {model} from './state.js';
import {$,format} from './utils.js';

// At 50% opacity opposite classifications would have the same mixed color.
// 60% preserves distinct colors for the two ways the regimes can disagree.
export const OVERLAY_OPACITY=.6;
export const OVERLAY_LEGEND=[
  {color:'#2c72ce',label:'Both continue'},
  {color:'#9c8a7f',label:'Only Regime 1 continues'},
  {color:'#768299',label:'Only Regime 2 continues'},
  {color:'#e69a4a',label:'Both act'}
];
export function overlapEnabled(){return !!$('overlapRegimes')?.checked;}
function syncPlotLayout(){
  const overlap=overlapEnabled();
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
function axes(fig,xmax,ymin,ymax,xTitle,yTitle){
  const {ctx,left,right,top,bottom}=fig;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,fig.W,fig.H);
  ctx.strokeStyle='#d8e1eb';ctx.lineWidth=1;ctx.strokeRect(left,top,right-left,bottom-top);
  ctx.fillStyle='#76859a';ctx.font='11px Arial';
  for(let i=0;i<=5;i++){
    const x=left+(right-left)*i/5,y=bottom-(bottom-top)*i/5;
    ctx.textAlign='center';ctx.fillText(format(xmax*i/5,1),x,bottom+17);
    ctx.textAlign='right';ctx.fillText(format(ymin+(ymax-ymin)*i/5,3),left-6,y+4);
  }
  ctx.textAlign='center';ctx.fillText(xTitle,(left+right)/2,fig.H-5);
  ctx.save();ctx.translate(11,(top+bottom)/2);ctx.rotate(-Math.PI/2);ctx.fillText(yTitle,0,0);ctx.restore();
}
function viewMaxX(){if(!model.solution)return 1;const v=$('viewX').value;return v==='full'?model.solution.xmax:Math.min(model.solution.xmax,Number(v));}
function drawRegion(id,regime){
  const fig=setupCanvas(id);
  const vMax=viewMaxX();
  axes(fig,vMax,model.solution.params.cmin,model.solution.params.cmax,'surplus  x','rate  c');
  paintRegion(fig,regime);drawPinnedRegion(fig,regime);
}
function paintRegion(fig,regime){
  const {ctx,left,right,top,bottom}=fig,vMax=viewMaxX();
  const stepX=(right-left)*model.solution.dx/vMax,stepY=(bottom-top)/model.solution.nC;
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  ctx.fillStyle='#e69a4a';ctx.fillRect(left,top,right-left,bottom-top);
  ctx.fillStyle='#2c72ce';
  for(let k=0;k<model.solution.nC;k++){
    const flag=regime===1?model.solution.levels[k].mask1:model.solution.levels[k].mask2;
    // Align cell edges with device pixels to avoid seams between rate rows.
    const y=Math.round((bottom-(k+1)*stepY)*fig.dpr)/fig.dpr;
    const yEnd=Math.round((bottom-k*stepY)*fig.dpr)/fig.dpr;
    for(let j=1;j<model.solution.nX;j++){
      if(!flag[j])continue;
      const a=j;while(j+1<model.solution.nX&&flag[j+1])j++;
      const x=Math.round((left+(a-.5)*stepX)*fig.dpr)/fig.dpr;
      const xEnd=Math.round((left+(j+.5)*stepX)*fig.dpr)/fig.dpr;
      ctx.fillRect(x,y,xEnd-x,yEnd-y);
    }
  }
  ctx.restore();
}
function drawPinnedRegion(fig,regime){
  const {ctx,left,right,top,bottom}=fig,vMax=viewMaxX(),stepY=(bottom-top)/model.solution.nC;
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
  const fig=setupCanvas(id),canvas=$(id);
  axes(fig,viewMaxX(),model.solution.params.cmin,model.solution.params.cmax,'surplus  x','rate  c');
  paintRegion(fig,1);
  // Composite the complete second map once. Applying alpha to individual
  // orange/blue rectangles would blend the top map with itself as well.
  const layer=document.createElement('canvas');
  layer.width=canvas.width;layer.height=canvas.height;
  const ctx=layer.getContext('2d');ctx.setTransform(fig.dpr,0,0,fig.dpr,0,0);
  paintRegion({...fig,ctx},2);
  fig.ctx.save();fig.ctx.globalAlpha=OVERLAY_OPACITY;
  fig.ctx.drawImage(layer,0,0,fig.W,fig.H);fig.ctx.restore();
  drawPinnedRegion(fig,1);drawPinnedRegion(fig,2);
}
function drawSlice(id,regime){
  if(!model.solution)return;
  const fig=setupCanvas(id,320);const {ctx,left,right,top,bottom}=fig;
  const row=model.solution.levels[Number($('sliceSlider').value)];const gap=regime===1?row.gap1:row.gap2;
  let max=0;for(let j=1;j<gap.length-1 && j*model.solution.dx<=viewMaxX();j++)max=Math.max(max,gap[j]);max=max>0?max*1.08:1;
  const vMax=viewMaxX();
  axes(fig,vMax,0,max,'surplus  x','normalized gap');
  const xScale=(right-left)*model.solution.dx/vMax, yScale=(bottom-top)/max;
  ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
  ctx.strokeStyle='#2267c6';ctx.lineWidth=1.7;ctx.beginPath();
  for(let j=0;j<=model.solution.nX;j++){
    const x=left+j*xScale,y=bottom-gap[j]*yScale;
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
  const row=model.solution.levels[Number($('sliceSlider').value)],vMax=viewMaxX();
  let max=0;
  for(const gap of [row.gap1,row.gap2])for(let j=1;j<gap.length-1&&j*model.solution.dx<=vMax;j++)max=Math.max(max,gap[j]);
  max=max>0?max*1.08:1;
  axes(fig,vMax,0,max,'surplus  x','normalized gap');
  const xScale=(right-left)*model.solution.dx/vMax,yScale=(bottom-top)/max;
  for(const regime of [1,2]){
    const gap=regime===1?row.gap1:row.gap2;
    ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,bottom-top);ctx.clip();
    ctx.globalAlpha=regime===1?1:OVERLAY_OPACITY;
    ctx.strokeStyle=regime===1?'#2267c6':'#a7400b';ctx.lineWidth=2.5;
    ctx.setLineDash(regime===1?[]:[6,3]);ctx.beginPath();
    for(let j=0;j<=Math.min(model.solution.nX,Math.ceil(vMax/model.solution.dx));j++){
      const x=left+j*xScale,y=bottom-gap[j]*yScale;
      if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();ctx.restore();
    const bands=regime===1?row.b1:row.b2;
    const description=bands.length?bands.map(([a,b])=>`(${format(a,2)}, ${format(b,2)})`).join(' ∪ '):'No continuation interval';
    $('sliceOverlayBands'+regime).textContent=`Regime ${regime} continuation: ${description}`;
  }
}
function drawRateSlices(){if(overlapEnabled())drawSliceOverlay();else{drawSlice('slice1',1);drawSlice('slice2',2);}}
function drawAll(){syncPlotLayout();if(model.solution){
    if(overlapEnabled())drawRegionOverlay();else{drawRegion('map1',1);drawRegion('map2',2);}
    drawRateSlices();
    $('sliceLabel').textContent=format(model.solution.levels[Number($('sliceSlider').value)].c,5);
    $('referenceInfo').textContent=model.pinned?'Dashed white lines: pinned boundaries.':'';}
  if(model.sweepResult)drawSweep();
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

export {drawAll,drawSlice,drawRateSlices,drawRegion,drawRegionOverlay,drawSweep};

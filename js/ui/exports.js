import {model} from './state.js';
import {$,format} from './utils.js';
import {drawRegion,drawRegionOverlay,overlapEnabled,OVERLAY_LEGEND,CONTOUR_STYLES} from './charts.js';
import {gapAt,continuesAt} from '../math/solution-data.js';

function saveBlob(content,type,filename){const blob=content instanceof Blob?content:new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadCSV(which){
  if(!model.solution)return;
  const lines=[];
  if(which==='bands'){
    lines.push('regime,c,band,first_grid_x,last_grid_x');
    for(const row of model.solution.levels)for(const i of [1,2])for(const [index,b] of (i===1?row.b1:row.b2).entries())lines.push([i,row.c,index+1,...b].join(','));
  } else {
    lines.push('regime,c,x,continuation,normalized_gap');
    for(const row of model.solution.levels)for(const i of [1,2])for(let j=0;j<=model.solution.nX;j++)lines.push([i,row.c,format(j*model.solution.dx,8),Number(continuesAt(row,i,j)),gapAt(row,i,j)].join(','));
  }
  saveBlob(lines.join('\n'),'text/csv',which==='bands'?'ratcheting_bands.csv':'ratcheting_grid.csv');
}
function exportImages(){if(!model.solution)return;
  if(overlapEnabled()){
    drawRegionOverlay();
    const source=$('mapOverlay'),cv=document.createElement('canvas');
    const cssWidth=Math.max(230,Math.round(source.getBoundingClientRect().width)),ratio=source.width/cssWidth;
    const columns=cssWidth>=620?2:1;
    const contourNote=$('showContours').checked?20:0;
    cv.width=source.width;cv.height=source.height+(80+Math.ceil(4/columns)*22+contourNote)*ratio;
    const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
    ctx.scale(ratio,ratio);ctx.fillStyle='#294261';ctx.font='16px Arial';
    ctx.fillText('Regime 1 + Regime 2',20,25);
    ctx.font='12px Arial';ctx.fillText('Regime 2 on top, 40% transparent',20,45);
    if(contourNote){
      ctx.fillStyle=CONTOUR_STYLES[0].color;ctx.fillText('R1: solid',20,65);
      ctx.fillStyle=CONTOUR_STYLES[1].color;ctx.fillText('R2: dashed',105,65);
    }
    const chartHeight=source.height/ratio;
    ctx.drawImage(source,0,55+contourNote,source.width/ratio,chartHeight);
    OVERLAY_LEGEND.forEach(({color,label},index)=>{
      const x=20+(index%columns)*(cssWidth/columns),y=chartHeight+78+contourNote+Math.floor(index/columns)*22;
      ctx.fillStyle=color;ctx.fillRect(x,y-10,12,10);
      ctx.fillStyle='#42566f';ctx.fillText(label,x+18,y);
    });
    cv.toBlob(blob=>saveBlob(blob,'image/png','ratcheting_regions_overlaid.png'),'image/png');
    return;
  }
  drawRegion('map1',1);drawRegion('map2',2);
  const a=$('map1'),b=$('map2');const gap=20,dpr=1;
  const cv=document.createElement('canvas');cv.width=a.width+b.width+gap;cv.height=Math.max(a.height,b.height)+40;
  const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle='#294261';ctx.font='20px Arial';ctx.fillText('Regime 1',20,25);ctx.fillText('Regime 2',a.width+gap+20,25);
  ctx.drawImage(a,0,38);ctx.drawImage(b,a.width+gap,38);
  cv.toBlob(blob=>saveBlob(blob,'image/png','ratcheting_regions.png'),'image/png');
}

export {saveBlob,downloadCSV,exportImages};

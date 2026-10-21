import {model} from './state.js';
import {$,format} from './utils.js';
import {drawRegion} from './charts.js';

function saveBlob(content,type,filename){const blob=content instanceof Blob?content:new Blob([content],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadCSV(which){
  if(!model.solution)return;
  const lines=[];
  if(which==='bands'){
    lines.push('regime,c,band,first_grid_x,last_grid_x');
    for(const row of model.solution.levels)for(const i of [1,2])for(const [index,b] of (i===1?row.b1:row.b2).entries())lines.push([i,row.c,index+1,...b].join(','));
  } else {
    lines.push('regime,c,x,continuation,normalized_gap');
    for(const row of model.solution.levels)for(const i of [1,2])for(let j=0;j<=model.solution.nX;j++)lines.push([i,row.c,format(j*model.solution.dx,8),(i===1?row.mask1:row.mask2)[j],(i===1?row.gap1:row.gap2)[j]].join(','));
  }
  saveBlob(lines.join('\n'),'text/csv',which==='bands'?'ratcheting_bands.csv':'ratcheting_grid.csv');
}
function exportImages(){if(!model.solution)return;
  drawRegion('map1',1);drawRegion('map2',2);
  const a=$('map1'),b=$('map2');const gap=20,dpr=1;
  const cv=document.createElement('canvas');cv.width=a.width+b.width+gap;cv.height=Math.max(a.height,b.height)+40;
  const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle='#294261';ctx.font='20px Arial';ctx.fillText('Regime 1',20,25);ctx.fillText('Regime 2',a.width+gap+20,25);
  ctx.drawImage(a,0,38);ctx.drawImage(b,a.width+gap,38);
  cv.toBlob(blob=>saveBlob(blob,'image/png','ratcheting_regions.png'),'image/png');
}

export {saveBlob,downloadCSV,exportImages};

import {model} from './state.js';
import {regionsTikz,regionsDAT} from './tikz-export.js';
import {curvatureTikz,curvatureDAT} from './curvature-export.js';
import {$,format} from './utils.js';
import {currentCurvature,currentViewports,currentContours,overlapEnabled} from './charts.js';
import {publicationScene,renderPublicationCanvas,publicationPDF,publicationPNG} from './publication.js';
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
function currentPublication(){
  if(!model.solution)return null;
  const views=currentViewports(),combined=overlapEnabled();
  const contours=currentContours(views,combined);
  const pinned=$('showReference').checked?model.pinned:null;
  return {scene:publicationScene(model.solution,views,{combined,contours,pinned}),name:combined?'ratcheting_regions_overlaid':'ratcheting_regions'};
}
function exportImages(){
  const publication=currentPublication();if(!publication)return;
  const canvas=renderPublicationCanvas(publication.scene,document.createElement('canvas'));
  canvas.toBlob(async blob=>{if(blob)saveBlob(await publicationPNG(blob),'image/png',publication.name+'.png');},'image/png');
}
function exportPDF(){
  const publication=currentPublication();if(!publication)return;
  saveBlob(publicationPDF(publication.scene),'application/pdf',publication.name+'.pdf');
}

function exportTikz(){
  if(!model.solution)return;
  const views=currentViewports(),combined=overlapEnabled();
  const contours=currentContours(views,combined);
  const pinned=$('showReference').checked?model.pinned:null;
  saveBlob(regionsTikz(model.solution,views,{combined,contours,pinned}),'text/plain;charset=utf-8','ratcheting-regions.tex');
}
function exportDAT(){
  if(!model.solution)return;
  const views=currentViewports(),combined=overlapEnabled();
  saveBlob(regionsDAT(model.solution,views,combined),'text/plain;charset=utf-8','ratcheting-regions.dat');
}

function exportCurvature(format){
  const snapshot=currentCurvature();if(!snapshot)return;
  const selected=$('curvatureExportRegime').value;
  const regimes=selected==='both'?[1,2]:[Number(selected)];
  const name='ratcheting-curvature'+(selected==='both'?'':'-regime'+selected);
  const content=format==='tex'?curvatureTikz(snapshot,regimes):curvatureDAT(snapshot,regimes);
  saveBlob(content,'text/plain;charset=utf-8',name+'.'+format);
}
function exportCurvatureTikz(){exportCurvature('tex');}
function exportCurvatureDAT(){exportCurvature('dat');}

export {saveBlob,downloadCSV,exportImages,exportPDF,exportTikz,exportDAT,exportCurvatureTikz,exportCurvatureDAT};

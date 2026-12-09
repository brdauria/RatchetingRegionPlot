import {fixedRate} from './solver.js';

// Reconstruct V_i^k = V_i^N + dc * sum_{l=k}^{N-1} gap_i^l.
// Include the cap (k=N) and retain only the requested spatial grid.
export function valueGrid(solution,regime,last=solution.nX){
  const {nC,dx,dc,params,levels}=solution;
  const cap=fixedRate(params),rows=new Array(nC+1);
  const premium=new Float64Array(last+1);
  rows[nC]=Float64Array.from(premium,(_,j)=>cap.value(j*dx,regime-1));
  for(let k=nC-1;k>=0;k--){
    const row=levels[k],dense=row['gap'+regime];
    if(dense){
      for(let j=1;j<=last;j++)premium[j]+=dc*dense[j];
    }else{
      for(const {start,gap} of row['runs'+regime]){
        if(start>last)break;
        for(let j=0;j<gap.length&&start+j<=last;j++)premium[start+j]+=dc*gap[j];
      }
    }
    rows[k]=Float64Array.from(premium,(v,j)=>rows[nC][j]+v);
  }
  return rows;
}

// Maximum of the piecewise bilinear grid on 0 <= j <= rightIndex.
// Include the interpolated right edge, not the next (invisible) grid node.
export function visibleValueMax(rows,rightIndex){
  const end=Math.min(rows[0].length-1,Math.max(0,rightIndex));
  const j=Math.floor(end),fraction=end-j;
  let max=0;
  for(const row of rows){
    for(let i=0;i<=j;i++)max=Math.max(max,row[i]);
    if(fraction>0)max=Math.max(max,row[j]+fraction*(row[j+1]-row[j]));
  }
  return max;
}

// Levels for one regime. The explicit step is additive for linear
// spacing and multiplicative for log spacing. The count is a maximum when a
// custom step is supplied. Never contour the zero boundary or maximum plateau.
export function contourLevels(max,{scale='linear',count=10,first=null,step=null}={}){
  if(!['linear','log'].includes(scale)||!Number.isInteger(count)||count<1||count>40)
    throw Error('Choose between 1 and 40 levels.');
  if(first!==null&&!(Number.isFinite(first)&&first>0))throw Error('First level must be positive.');
  if(step!==null&&!(Number.isFinite(step)&&step>(scale==='log'?1:0)))
    throw Error(scale==='log'?'Level ratio must exceed 1.':'Level step must be positive.');
  if(!(max>0&&Number.isFinite(max)))return [];
  const start=first??(scale==='log'?max/100:(step??max/(count+1)));
  if(!(start>0&&start<max))return [];
  const spacing=step??(scale==='log'?Math.exp((Math.log(max)-Math.log(start))/count):(max-start)/count);
  const out=[];
  for(let i=0;i<count;i++){
    const level=scale==='log'?start*spacing**i:start+i*spacing;
    if(!(level<max)|| (out.length&&level<=out.at(-1)))break;
    out.push(level);
  }
  return out;
}

// Marching squares in grid-index coordinates (j,k). Join by grid-edge ID,
// rather than by rounded coordinates, so dashed strokes remain continuous.
// In an ambiguous saddle cell the bilinear asymptotic decider chooses connectivity.
export function contourPaths(rows,level){
  const nx=rows[0].length-1,nc=rows.length-1,stride=nx+1;
  const points=new Map(),links=new Map(),edges=[];
  function link(a,b){
    const id=edges.length;edges.push([a,b]);
    for(const key of [a,b]){
      if(!links.has(key))links.set(key,[]);
      links.get(key).push(id);
    }
  }
  for(let k=0;k<nc;k++)for(let j=0;j<nx;j++){
    const a=rows[k][j],b=rows[k][j+1],c=rows[k+1][j+1],d=rows[k+1][j];
    const mask=(a>=level?1:0)|(b>=level?2:0)|(c>=level?4:0)|(d>=level?8:0);
    if(mask===0||mask===15)continue;
    const v=[a,b,c,d],xy=[[j,k],[j+1,k],[j+1,k+1],[j,k+1]];
    const ids=[2*(k*stride+j),2*(k*stride+j+1)+1,2*((k+1)*stride+j),2*(k*stride+j)+1];
    const crossings=[];
    for(let e=0;e<4;e++){
      const f=(e+1)%4;
      if((v[e]>=level)===(v[f]>=level))continue;
      const id=ids[e];crossings.push(id);
      if(!points.has(id)){
        const t=(level-v[e])/(v[f]-v[e]);
        points.set(id,[xy[e][0]+t*(xy[f][0]-xy[e][0]),xy[e][1]+t*(xy[f][1]-xy[e][1])]);
      }
    }
    if(crossings.length===2)link(...crossings);
    else if(crossings.length===4){
      const [e0,e1,e2,e3]=crossings;
      // Asymptotic decider for bilinear interpolation; center tie is harmless.
      const q=(a-level)*(c-level)-(b-level)*(d-level);
      if(q>0||(q===0&&mask===5)){link(e0,e1);link(e2,e3);}
      else{link(e0,e3);link(e1,e2);}
    }
  }
  const used=new Uint8Array(edges.length),paths=[];
  function trace(start){
    let key=start;const path=[points.get(key)];
    for(;;){
      const id=links.get(key).find(i=>!used[i]);
      if(id===undefined)break;
      used[id]=1;const [a,b]=edges[id];key=a===key?b:a;path.push(points.get(key));
    }
    if(path.length>1)paths.push(path);
  }
  for(const [key,adj] of links)if(adj.length===1)trace(key);
  for(let i=0;i<edges.length;i++)if(!used[i])trace(edges[i][0]);
  return paths;
}

import {fixedRate} from './solver.js';

export function gapAt(row,regime,j) {
  const dense=row['gap'+regime];
  if(dense)return dense[j]??0;
  for(const {start,gap} of row['runs'+regime]) {
    if(j<start)break;
    if(j<start+gap.length)return gap[j-start];
  }
  return 0;
}

export function continuesAt(row,regime,j) {
  const segments=row['segments'+regime];
  if(!segments)return !!row['mask'+regime]?.[j];
  return segments.some(([first,last])=>j>=first&&j<=last);
}

/**
 * Reconstruct only the requested value slice. At contact, its curvature comes
 * from the first higher level that continues (or from the analytic cap).
 * Omit stencils that straddle a change of branch.
 */
export function curvatureSlice(solution,k) {
  const {nX,nC,dx,dc,params,levels}=solution;
  const cap=fixedRate(params);
  const output={};
  for(const regime of [1,2]) {
    const premium=new Float64Array(nX+1);
    const branch=new Int32Array(nX+1).fill(nC);
    for(let level=nC-1;level>=k;level--) {
      const row=levels[level];
      if(row['gap'+regime]) {
        const values=row['gap'+regime];
        for(let j=1;j<=nX;j++)premium[j]+=dc*values[j];
      } else {
        for(const {start,gap} of row['runs'+regime])
          for(let offset=0;offset<gap.length;offset++)premium[start+offset]+=dc*gap[offset];
      }
      for(const [first,last] of row['segments'+regime])
        if(first<=nX)branch.fill(level,first,Math.min(last,nX)+1);
    }

    const curvature=new Float64Array(nX+1).fill(NaN);
    const boundaries=[],currentBoundaries=[];
    for(let j=2;j<=nX;j++) {
      if(branch[j]===branch[j-1])continue;
      const x=(j-.5)*dx;
      boundaries.push(x);
      if(branch[j]===k || branch[j-1]===k)currentBoundaries.push(x);
    }
    for(let j=1;j<nX;j++) {
      if(branch[j-1]!==branch[j] || branch[j]!==branch[j+1])continue;
      // Difference the premium, not two copies of the large cap value.
      curvature[j]=cap.curvature(j*dx,regime-1)+
        ((premium[j+1]-premium[j])-(premium[j]-premium[j-1]))/(dx*dx);
    }
    if(k===nC)curvature[0]=cap.curvature(0,regime-1);
    if(k===nC || (Number.isFinite(solution.tailCertifiedAt) && nX>=solution.solveNX))
      curvature[nX]=cap.curvature(nX*dx,regime-1);
    output['curvature'+regime]=curvature;
    output['boundaries'+regime]=boundaries;
    output['currentBoundaries'+regime]=currentBoundaries;
  }
  return output;
}

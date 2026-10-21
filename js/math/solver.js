/* Coupled two-regime ratcheting HJB solver.
   States: i=1,2. Regime-dependent sigma_i>0 and r_i>0.
   At c_k, V_k=max over irreversible increases.
   M-matrix exponential-fitted discretization, solved by Howard policy iteration.
   No external dependencies; runs in a browser Worker and under Node for tests.
*/
import {checkGridLimits} from './limits.js';
import {validateModelParameters} from './parameters.js';
'use strict';
function determinant(lambda, p) {
  const a1=0.5*p.sigma1*p.sigma1, a2=0.5*p.sigma2*p.sigma2;
  const b1=p.mu1-p.cmax, b2=p.mu2-p.cmax;
  return (a1*lambda*lambda+b1*lambda-p.r1-p.q1)*(a2*lambda*lambda+b2*lambda-p.r2-p.q2)-p.q1*p.q2;
}
function negRootMagnitude(mu,c,beta,sigma) {
  const b=mu-c, sig2=sigma*sigma;
  const root=Math.sqrt(b*b+2*sig2*beta);
  return b>=0 ? (b+root)/sig2 : 2*beta/(root-b);
}
function fixedRate(p) {
  p=validateModelParameters(p);
  const g1=negRootMagnitude(p.mu1,p.cmax,p.r1+p.q1,p.sigma1);
  const g2=negRootMagnitude(p.mu2,p.cmax,p.r2+p.q2,p.sigma2);
  function bisect(lo,hi,signAtLo) {
    for(let k=0;k<78;k++) {
      const mid=0.5*(lo+hi), dm=determinant(mid,p);
      if ((dm>0)===signAtLo) lo=mid; else hi=mid;
    }
    return 0.5*(lo+hi);
  }
  // Slow negative eigenvalue in (-min(gamma_i), 0): D(-min)<0, D(0)>0.
  const slow=bisect(-Math.min(g1,g2),0,false);
  let far=-Math.max(g1,g2)*2-1;
  while(determinant(far,p)<=0) far=far*2-1;
  const fast=bisect(far,-Math.max(g1,g2),true);
  function eigen(lambda) {
    const d1=0.5*p.sigma1*p.sigma1*lambda*lambda+(p.mu1-p.cmax)*lambda-p.r1-p.q1;
    const d2=0.5*p.sigma2*p.sigma2*lambda*lambda+(p.mu2-p.cmax)*lambda-p.r2-p.q2;
    // Either row gives a null vector. Use the larger one to avoid cancellation.
    const [v1,v2]=Math.max(p.q1,Math.abs(d1))>=Math.max(p.q2,Math.abs(d2))
      ? [p.q1,-d1] : [-d2,p.q2];
    const scale=Math.max(Math.abs(v1),Math.abs(v2));
    return [v1/scale,v2/scale];
  }
  const vs=eigen(slow),vf=eigen(fast);
  const det=vs[0]*vf[1]-vf[0]*vs[1];
  if(Math.abs(det)<1e-12) throw Error('Ill-conditioned fixed-rate eigenvectors; try slightly different parameters.');
  // cmax (R-Q)^(-1) 1, as in the paper's equations (3.9)-(3.16).
  // Expanded determinant avoids subtracting q1*q2 from nearly equal products.
  const delta=p.r1*p.r2+p.r1*p.q2+p.r2*p.q1;
  const lim=[p.cmax*(p.r2+p.q1+p.q2)/delta,
    p.cmax*(p.r1+p.q1+p.q2)/delta];
  const A=(-lim[0]*vf[1]+lim[1]*vf[0])/det;
  const B=(-lim[1]*vs[0]+lim[0]*vs[1])/det;
  return {
    roots:[slow,fast],
    value(x,i) {return A*vs[i]*Math.expm1(slow*x)+B*vf[i]*Math.expm1(fast*x);},
    slope(x,i) {return A*vs[i]*slow*Math.exp(slow*x)+B*vf[i]*fast*Math.exp(fast*x);},
    limit:lim
  };
}
function bernoulli(z) {
  if(Math.abs(z)<1e-5) return 1-z/2+z*z/12-z*z*z*z/720;
  if(z>60) return z*Math.exp(-z)/(1-Math.exp(-z));
  if(z< -60) return -z;
  return z/Math.expm1(z);
}
function stencil(drift,dx,sigma=1) {
  const diffusion=0.5*sigma*sigma;
  const z=drift*dx/diffusion; // dimensionless Peclet number
  const left=diffusion/(dx*dx)*bernoulli(z);
  const right=diffusion/(dx*dx)*bernoulli(-z);
  return [left,right];
}
function bands(binary,dx,minCells=2) {
  const out=[];
  let start=-1;
  for(let j=1;j<=binary.length;j++) {
    const yes=j<binary.length && binary[j]!==0;
    if(yes && start<0) start=j;
    if(!yes && start>=0) {
      if(j-start>=minCells) out.push([+(start*dx).toFixed(5),+((j-1)*dx).toFixed(5)]);
      start=-1;
    }
  }
  return out;
}
function solve(p, notify, limits) {
  p=validateModelParameters(p);
  for(const key of ['cmin','dx','dc','xmax'])
    if(!Number.isFinite(p[key]))throw Error(`Require finite ${key}.`);
  if(p.cmin<0)throw Error('Require cmin ≥ 0.');
  const {nX,nC}=checkGridLimits(p,limits);
  const dx=p.xmax/nX,dc=(p.cmax-p.cmin)/nC, n=nX-1;
  const top=fixedRate(p);
  // Arrays include both spatial boundaries, indexed j=0..nX.
  let g1=new Float64Array(nX+1),g2=new Float64Array(nX+1);
  for(let j=0;j<=nX;j++) {g1[j]=top.value(j*dx,0);g2[j]=top.value(j*dx,1);}
  g1[0]=g2[0]=0;
  const slope0=[top.slope(0,0),top.slope(0,1)];
  const levels=[];let totalPolicy=0, worstResidual=0, negativeGap=0;
  let previousMask1=null,previousMask2=null;
  for(let k=nC-1;k>=0;k--) {
    const c=p.cmin+k*dc;
    const [l1,h1]=stencil(p.mu1-c,dx,p.sigma1);
    const [l2,h2]=stencil(p.mu2-c,dx,p.sigma2);
    const d1=l1+h1+p.r1+p.q1, d2=l2+h2+p.r2+p.q2;
    const f1=new Float64Array(nX+1), f2=new Float64Array(nX+1);
    for(let j=1;j<nX;j++) {
      f1[j]=l1*g1[j-1]+h1*g1[j+1]+p.q1*g2[j]-d1*g1[j]+c;
      f2[j]=l2*g2[j-1]+h2*g2[j+1]+p.q2*g1[j]-d2*g2[j]+c;
    }
    // Policy iteration for LCP min(w, M(c)w-f)=0, with w=0 on the spatial boundaries.
    let cont1=new Uint8Array(nX+1),cont2=new Uint8Array(nX+1);
    for(let j=1;j<nX;j++) {cont1[j]=previousMask1?previousMask1[j]:(f1[j]>0?1:0);
      cont2[j]=previousMask2?previousMask2[j]:(f2[j]>0?1:0);}
    let w1=new Float64Array(nX+1),w2=new Float64Array(nX+1);
    let iterations=0;
    for(;iterations<Math.max(600,nX+20);iterations++) {
      // 2x2 block Thomas (non-symmetric M matrix), with action rows = identity.
      const a11=new Float64Array(nX), a12=new Float64Array(nX),a21=new Float64Array(nX),a22=new Float64Array(nX);
      const y1=new Float64Array(nX),y2=new Float64Array(nX);
      for(let j=1;j<nX;j++) {
        const C1=!!cont1[j],C2=!!cont2[j];
        const prev1=C1? -l1 : 0, prev2=C2? -l2 : 0;
        const off12=C1?-p.q1:0,off21=C2?-p.q2:0;
        const b11=(C1?d1:1)-prev1*a11[j-1];
        const b12=off12-prev1*a12[j-1];
        const b21=off21-prev2*a21[j-1];
        const b22=(C2?d2:1)-prev2*a22[j-1];
        const rhs1=(C1?f1[j]:0)-prev1*y1[j-1];
        const rhs2=(C2?f2[j]:0)-prev2*y2[j-1];
        const det=b11*b22-b12*b21;
        if(!(det>1e-18)) throw Error('Block tridiagonal linear solver lost diagonal dominance.');
        const inv11=b22/det, inv12=-b12/det,inv21=-b21/det,inv22=b11/det;
        y1[j]=inv11*rhs1+inv12*rhs2;
        y2[j]=inv21*rhs1+inv22*rhs2;
        const next1=C1?-h1:0,next2=C2?-h2:0;
        a11[j]=inv11*next1; a12[j]=inv12*next2;
        a21[j]=inv21*next1; a22[j]=inv22*next2;
      }
      for(let j=nX-1;j>=1;j--) {
        w1[j]=y1[j]-a11[j]*w1[j+1]-a12[j]*w2[j+1];
        w2[j]=y2[j]-a21[j]*w1[j+1]-a22[j]*w2[j+1];
      }
      let changed=0;
      for(let j=1;j<nX;j++) {
        // Compare HJB branches: f-Mw versus -w. Continue iff first is larger.
        const res1=d1*w1[j]-l1*w1[j-1]-h1*w1[j+1]-p.q1*w2[j]-f1[j];
        const res2=d2*w2[j]-l2*w2[j-1]-h2*w2[j+1]-p.q2*w1[j]-f2[j];
        const newC1=res1<w1[j]-1e-11?1:0;
        const newC2=res2<w2[j]-1e-11?1:0;
        if(newC1!==cont1[j]){cont1[j]=newC1;changed++;}
        if(newC2!==cont2[j]){cont2[j]=newC2;changed++;}
      }
      if(!changed) break;
    }
    if(iterations>=Math.max(600,nX+20)) throw Error(`Policy iteration failed at c=${c.toPrecision(5)}. Try a coarser grid or larger xmax.`);
    totalPolicy+=iterations+1;
    let residual=0;
    for(let j=1;j<nX;j++) {
      const rw1=d1*w1[j]-l1*w1[j-1]-h1*w1[j+1]-p.q1*w2[j]-f1[j];
      const rw2=d2*w2[j]-l2*w2[j-1]-h2*w2[j+1]-p.q2*w1[j]-f2[j];
      residual=Math.max(residual,Math.abs(Math.min(w1[j],rw1)),Math.abs(Math.min(w2[j],rw2)));
      negativeGap=Math.min(negativeGap,w1[j],w2[j]);
    }
    worstResidual=Math.max(worstResidual,residual);
    // Gap-based classification: policy choice is numerically unstable on exact contact.
    const eps=Math.max(3e-8*dc, 3e-10);
    let C1=new Uint8Array(nX+1),C2=new Uint8Array(nX+1);
    for(let j=1;j<nX;j++) {C1[j]=w1[j]>eps?1:0;C2[j]=w2[j]>eps?1:0;g1[j]+=w1[j];g2[j]+=w2[j];}
    const row={c, b1:bands(C1,dx,2), b2:bands(C2,dx,2), mask1:C1,mask2:C2,
      // normalized gaps for analytical comparisons, values per rate increment
      gap1:Float32Array.from(w1,v=>v/dc),gap2:Float32Array.from(w2,v=>v/dc),iter:iterations+1};
    levels[k]=row; previousMask1=cont1; previousMask2=cont2;
    if(notify) notify({done:nC-k,total:nC});
  }
  return {params:{...p}, dx,dc,nX,nC,xmax:p.xmax,levels,
    slope0,rootInfo:top.roots,policyTotal:totalPolicy,
    worstResidual,negativeGap, terminal1:top.value(p.xmax,0),terminal2:top.value(p.xmax,1),
    terminalLimit:top.limit,
    summary:{maxBands1:Math.max(...levels.map(r=>r.b1.length)),maxBands2:Math.max(...levels.map(r=>r.b2.length)),
     twoBandRates1:levels.filter(r=>r.b1.length>=2).length,twoBandRates2:levels.filter(r=>r.b2.length>=2).length}};
}
export {solve, fixedRate, stencil, bands};

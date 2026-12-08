/* Two-regime ratcheting solver with an analytic maximum-rate value.
   The lower rates use an exponentially fitted M-matrix and Howard iteration.
   The analytic right tail is checked against the discrete obstacle problem.
*/
import {checkGridLimits,DEFAULT_LIMITS} from './limits.js';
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
    curvature(x,i) {return A*vs[i]*slow**2*Math.exp(slow*x)+B*vf[i]*fast**2*Math.exp(fast*x);},
    increment(x,dx,i) {
      return A*vs[i]*Math.exp(slow*x)*Math.expm1(slow*dx)+
        B*vf[i]*Math.exp(fast*x)*Math.expm1(fast*dx);
    },
    // Both positive exponential terms decrease; dropping negative terms gives
    // an upper bound on the slope at every surplus >= x.
    slopeUpperBound(x,i) {
      return Math.max(0,A*vs[i]*slow)*Math.exp(slow*x)+
        Math.max(0,B*vf[i]*fast)*Math.exp(fast*x);
    },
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
function runsWhere(end,yes) {
  const out=[];
  let start=-1;
  for(let j=1;j<=end+1;j++) {
    if(j<=end && yes(j)) {if(start<0)start=j;}
    else if(start>=0) {
      out.push([start,j-1]);
      start=-1;
    }
  }
  return out;
}
function bandEndpoints(segments,dx,minCells) {
  return segments.filter(([a,b])=>b-a+1>=minCells)
    .map(([a,b])=>[+(a*dx).toFixed(5),+(b*dx).toFixed(5)]);
}
function bands(binary,dx,minCells=2) {
  return bandEndpoints(runsWhere(binary.length-1,j=>binary[j]!==0),dx,minCells);
}
function tailSlopeIndex(top,dx,maxIndex) {
  const canAct=j=>[0,1].every(i=>top.slopeUpperBound((j-1)*dx,i)<=1-1e-6);
  if(!canAct(maxIndex))return Infinity;
  let lo=2,hi=maxIndex;
  while(lo<hi) {
    const mid=Math.floor((lo+hi)/2);
    if(canAct(mid))hi=mid;else lo=mid+1;
  }
  return lo;
}
function solve(p, notify, limits=DEFAULT_LIMITS, {compact=false}={}) {
  p=validateModelParameters(p);
  for(const key of ['cmin','dx','dc','xmax'])
    if(!Number.isFinite(p[key]))throw Error(`Require finite ${key}.`);
  if(p.cmin<0)throw Error('Require cmin ≥ 0.');
  const {nX,nC}=checkGridLimits(p,limits);
  const dx=p.xmax/nX,dc=(p.cmax-p.cmin)/nC;
  const budget=Math.min(limits.maxSpatialSteps,Math.floor(limits.maxGridCells/nC));
  const top=fixedRate(p);
  const tailIndex=tailSlopeIndex(top,dx,budget);
  const [capLeft1,capRight1]=stencil(p.mu1-p.cmax,dx,p.sigma1);
  const [capLeft2,capRight2]=stencil(p.mu2-p.cmax,dx,p.sigma2);
  // Keep the premium over the analytic cap value for just the next rate.
  // The Taylor-free cap increments also avoid subtracting nearly equal values.
  const size=budget+2;
  const premium1=new Float64Array(size),premium2=new Float64Array(size);
  const inc1=new Float64Array(size),inc2=new Float64Array(size);
  const [f1,f2,w1,w2,a11,a12,a21,a22,y1,y2]=Array.from({length:10},()=>new Float64Array(size));
  const cont1=new Uint8Array(size),cont2=new Uint8Array(size);
  let incrementsThrough=-1,previousHorizon=0,support=0,solveNX=0,tailCertified=true;
  const slope0=[top.slope(0,0),top.slope(0,1)];
  const levels=[];let totalPolicy=0, worstResidual=0, negativeGap=0;
  let inheritedRows=0;
  for(let k=nC-1;k>=0;k--) {
    const c=p.cmin+k*dc;
    const [l1,h1]=stencil(p.mu1-c,dx,p.sigma1);
    const [l2,h2]=stencil(p.mu2-c,dx,p.sigma2);
    const d1=l1+h1+p.r1+p.q1, d2=l2+h2+p.r2+p.q2;
    const rateDifference=p.cmax-c;
    let horizon=Math.min(budget,Math.max(3,tailIndex,support+2));
    let prepared=0,positiveSource=false,certified=false;
    let iterations=0;
    for(;;) {
      for(let j=incrementsThrough+1;j<=horizon;j++) {
        inc1[j]=top.increment(j*dx,dx,0);inc2[j]=top.increment(j*dx,dx,1);
      }
      incrementsThrough=Math.max(incrementsThrough,horizon);
      for(let j=prepared+1;j<=horizon;j++) {
        // Subtract the cap's discrete equation before forming the source.
        // The cap is exact, and the difference of the two stencils applied
        // to it is evaluated using analytic increments.
        f1[j]=l1*(premium1[j-1]-premium1[j])+h1*(premium1[j+1]-premium1[j])+
          p.q1*(premium2[j]-premium1[j])-p.r1*premium1[j]+
          (h1-capRight1)*inc1[j]-(l1-capLeft1)*inc1[j-1]-rateDifference;
        f2[j]=l2*(premium2[j-1]-premium2[j])+h2*(premium2[j+1]-premium2[j])+
          p.q2*(premium1[j]-premium2[j])-p.r2*premium2[j]+
          (h2-capRight2)*inc2[j]-(l2-capLeft2)*inc2[j-1]-rateDifference;
        if(j>=previousHorizon) {
          cont1[j]=f1[j]>0?1:0;cont2[j]=f2[j]>0?1:0;
        }
        positiveSource ||= f1[j]>0 || f2[j]>0;
      }
      prepared=horizon;
      w1[horizon]=w2[horizon]=0;
      if(!positiveSource) {
        // Waiting has no positive residual in either regime with w=0.
        // The whole slice inherits the next rate, without a linear solve.
        w1.fill(0,1,horizon);w2.fill(0,1,horizon);
        cont1.fill(0,1,horizon);cont2.fill(0,1,horizon);
      } else {
        const maxIterations=Math.max(600,horizon+20);
        let converged=false;
        for(let pass=0;pass<maxIterations;pass++) {
          iterations++;
          // 2x2 block Thomas, reusing factors across policies and rates.
          for(let j=1;j<horizon;j++) {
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
          for(let j=horizon-1;j>=1;j--) {
            w1[j]=y1[j]-a11[j]*w1[j+1]-a12[j]*w2[j+1];
            w2[j]=y2[j]-a21[j]*w1[j+1]-a22[j]*w2[j+1];
          }
          let changed=0;
          for(let j=1;j<horizon;j++) {
            // Compare HJB branches: f-Mw versus -w. Continue iff first is larger.
            const res1=d1*w1[j]-l1*w1[j-1]-h1*w1[j+1]-p.q1*w2[j]-f1[j];
            const res2=d2*w2[j]-l2*w2[j-1]-h2*w2[j+1]-p.q2*w1[j]-f2[j];
            const newC1=res1<w1[j]-1e-11?1:0;
            const newC2=res2<w2[j]-1e-11?1:0;
            if(newC1!==cont1[j]){cont1[j]=newC1;changed++;}
            if(newC2!==cont2[j]){cont2[j]=newC2;changed++;}
          }
          if(!changed) {converged=true;break;}
        }
        if(!converged) throw Error(`Policy iteration failed at c=${c.toPrecision(5)}. Try a coarser grid.`);
      }
      // Include the first omitted node in the complementarity check.
      // At nodes farther right the two neighboring secant slopes of G are
      // <=1. The fitted right rate increases with drift, the left decreases,
      // and right-left is drift/dx, so their cap source is nonpositive.
      certified=horizon>=tailIndex && horizon>support &&
        f1[horizon]+l1*w1[horizon-1]<=0 &&
        f2[horizon]+l2*w2[horizon-1]<=0;
      if(certified || horizon===budget)break;
      horizon=Math.min(budget,horizon+Math.max(8,Math.ceil(horizon*.16)));
    }
    tailCertified &&= certified;
    solveNX=Math.max(solveNX,horizon);
    previousHorizon=horizon;
    totalPolicy+=iterations;
    if(!iterations)inheritedRows++;
    let residual=0;
    for(let j=1;j<horizon;j++) {
      const rw1=d1*w1[j]-l1*w1[j-1]-h1*w1[j+1]-p.q1*w2[j]-f1[j];
      const rw2=d2*w2[j]-l2*w2[j-1]-h2*w2[j+1]-p.q2*w1[j]-f2[j];
      residual=Math.max(residual,Math.abs(Math.min(w1[j],rw1)),Math.abs(Math.min(w2[j],rw2)));
      negativeGap=Math.min(negativeGap,w1[j],w2[j]);
    }
    worstResidual=Math.max(worstResidual,residual);
    // Gap-based classification: policy choice is numerically unstable on exact contact.
    const eps=Math.max(3e-8*dc, 3e-10);
    for(let j=1;j<horizon;j++) {
      premium1[j]+=w1[j];premium2[j]+=w2[j];
      if(premium1[j]!==0 || premium2[j]!==0)support=Math.max(support,j);
    }
    const segments1=runsWhere(horizon-1,j=>w1[j]>eps);
    const segments2=runsWhere(horizon-1,j=>w2[j]>eps);
    const row={c,b1:bandEndpoints(segments1,dx,2),b2:bandEndpoints(segments2,dx,2),
      segments1,segments2,iter:iterations};
    const end=Math.min(nX,horizon-1);
    function saveGaps(values,regime) {
      if(compact) {
        row['runs'+regime]=runsWhere(end,j=>values[j]!==0)
          .map(([start,last])=>({start,gap:Float64Array.from(values.subarray(start,last+1),v=>v/dc)}));
      } else {
        const gap=new Float64Array(nX+1),mask=new Uint8Array(nX+1);
        for(let j=1;j<=end;j++){gap[j]=values[j]/dc;mask[j]=values[j]>eps?1:0;}
        row['gap'+regime]=gap;row['mask'+regime]=mask;
      }
    }
    saveGaps(w1,1);saveGaps(w2,2);
    levels[k]=row;
    if(notify) notify({done:nC-k,total:nC});
  }
  return {params:{...p}, dx,dc,nX,nC,xmax:p.xmax,levels,
    slope0,rootInfo:top.roots,policyTotal:totalPolicy,inheritedRows,
    solveNX,solveMaxX:solveNX*dx,automaticExtension:solveNX>nX,tailCertifiedAt:tailCertified?solveNX*dx:null,
    worstResidual,negativeGap, terminal1:top.value(p.xmax,0),terminal2:top.value(p.xmax,1),
    terminalLimit:top.limit,
    summary:{maxBands1:Math.max(...levels.map(r=>r.b1.length)),maxBands2:Math.max(...levels.map(r=>r.b2.length)),
     twoBandRates1:levels.filter(r=>r.b1.length>=2).length,twoBandRates2:levels.filter(r=>r.b2.length>=2).length}};
}
export {solve, fixedRate, stencil, bands};

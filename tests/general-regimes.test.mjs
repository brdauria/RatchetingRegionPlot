import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixedRate,solve} from '../js/math/solver.js';
import {expandRegimeParameters} from '../js/math/parameters.js';

const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,`${a} not within ${tol} of ${b}`);
const base={sigma1:.8,sigma2:1.6,r1:.02,r2:.05,mu1:1.76,mu2:6.08,
  q1:.048,q2:.00368,cmin:0,cmax:2.88,dc:.12,dx:.2,xmax:60};
// Reference values were calculated independently by an adaptive ODE BVP solver.
const reference=JSON.parse(readFileSync(new URL('./fixed-rate-reference.json',import.meta.url),'utf8'));
for(const row of reference.cases) {
  const top=fixedRate(row.p);
  row.x.forEach((x,k)=>row.values[k].forEach((expected,i)=>near(top.value(x,i),expected,1e-7)));
}
const swap=p=>({...p,sigma1:p.sigma2,sigma2:p.sigma1,r1:p.r2,r2:p.r1,
  mu1:p.mu2,mu2:p.mu1,q1:p.q2,q2:p.q1});
const cases=[base,{...base,sigma1:1,sigma2:1},{...base,r1:.03,r2:.03},
  {...base,sigma1:2.5,sigma2:.45,r1:.007,r2:.12,mu1:-.5,mu2:3.2},swap(base)];
for(const p of cases) {
  const top=fixedRate(p);
  assert.ok(top.roots[1]<top.roots[0] && top.roots[0]<0);
  // Independent 2x2 resolvent identities for the asymptotic values.
  near((p.r1+p.q1)*top.limit[0]-p.q1*top.limit[1],p.cmax,1e-12);
  near((p.r2+p.q2)*top.limit[1]-p.q2*top.limit[0],p.cmax,1e-12);
  for(let i=0;i<2;i++) {
    near(top.value(0,i),0,1e-12);
    near(top.value(40/Math.abs(top.roots[0]),i),top.limit[i],1e-9);
    let previous=0;
    for(const x of [.001,.1,1,3,10,50]) {
      const v=top.value(x,i),slope=top.slope(x,i);
      assert.ok(v>=previous-1e-10 && v<=top.limit[i]+1e-9 && slope>=-1e-10);
      previous=v;
      // Differentiate the returned slope numerically to check the ODE,
      // independently of the characteristic determinant implementation.
      const h=1e-4;
      const curvature=(top.slope(x-2*h,i)-8*top.slope(x-h,i)+8*top.slope(x+h,i)-top.slope(x+2*h,i))/(12*h);
      const sigma=i===0?p.sigma1:p.sigma2,mu=i===0?p.mu1:p.mu2;
      const r=i===0?p.r1:p.r2,q=i===0?p.q1:p.q2;
      near(.5*sigma*sigma*curvature+(mu-p.cmax)*slope-(r+q)*v+q*top.value(x,1-i)+p.cmax,0,2e-7);
    }
  }
}
const general=solve(base),relabeled=solve(swap(base));
assert.ok(general.worstResidual<1e-8 && general.negativeGap>-1e-8);
assert.notEqual(general.terminalLimit[0],general.terminalLimit[1]);
assert.equal(general.params.sigma1,base.sigma1);
assert.equal(general.params.r2,base.r2);
for(let k=0;k<general.nC;k++) {
  const a=general.levels[k],b=relabeled.levels[k];
  assert.deepEqual(a.b1,b.b2);assert.deepEqual(a.b2,b.b1);
  for(let j=0;j<=general.nX;j++) {
    near(a.gap1[j],b.gap2[j],1e-6);near(a.gap2[j],b.gap1[j],1e-6);
  }
}
// Explicit equal coefficients must reproduce legacy common-coefficient calls.
const {sigma1,sigma2,r1,r2,...rest}=base;
const old={...rest,sigma:1,r:.0064};
const oldResult=solve(old),equal=solve({...rest,sigma1:1,sigma2:1,r1:.0064,r2:.0064});
assert.deepEqual(oldResult,equal);
for(const limit of equal.terminalLimit)near(limit,base.cmax/.0064,1e-10);
// Either unequal parameter alone must change the computed gaps.
for(const change of [{sigma2:1.4},{r2:.03}]) {
  const s=solve({...equal.params,...change});
  let difference=0;
  for(let k=0;k<s.nC;k++)for(let j=0;j<=s.nX;j++)
    difference=Math.max(difference,Math.abs(s.levels[k].gap2[j]-equal.levels[k].gap2[j]));
  assert.ok(difference>1e-3);
}
// Migration keeps partially edited drafts, and explicit fields win.
assert.deepEqual(expandRegimeParameters({sigma:'',r:'0.04',sigma2:'1.7'}),
  {sigma1:'',sigma2:'1.7',r1:'0.04',r2:'0.04'});
assert.equal(expandRegimeParameters({sigma:1,sigma1:0,sigma2:2,r:.01}).sigma1,0);
for(const key of ['sigma1','sigma2','r1','r2','q1','q2'])
  for(const value of [0,-1,NaN,Infinity]) {
    assert.throws(()=>fixedRate({...base,[key]:value}),new RegExp(key));
    assert.throws(()=>solve({...base,[key]:value}),new RegExp(key));
  }
console.log('PASS: unequal coefficients, fixed-rate ODE and limits, regime relabeling, equal-case regression, and legacy migration');

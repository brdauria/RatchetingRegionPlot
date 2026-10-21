import assert from 'node:assert/strict';
import {solve, fixedRate, stencil} from '../js/math/solver.js';

const p={sigma:1,r:.0064,mu1:1.76,mu2:6.08,q1:.048,q2:.00368,cmin:2.08,cmax:2.88,dc:.8,dx:.06,xmax:100};
const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,`${a} not within ${tol} of ${b}`);
const top=fixedRate(p);
near(top.value(0,0),0,1e-8);
near(top.value(0,1),0,1e-8);
assert.ok(top.roots[0]<0&&top.roots[1]<top.roots[0]);
const result=solve(p);
assert.ok(result.worstResidual<1e-8);
assert.equal(result.levels[0].b1.length,1);
assert.equal(result.levels[0].b2.length,2);
near(result.levels[0].b2[0][1],1.66,.5);
near(result.levels[0].b2[1][0],4.41,.6);
near(result.levels[0].b2[1][1],12.01,.6);
const symmetric=solve({sigma:1,r:.05,mu1:2,mu2:2,q1:.12,q2:.09,cmin:0,cmax:2,dc:.04,dx:.15,xmax:50});
assert.ok(symmetric.worstResidual<1e-8);
for(const row of symmetric.levels)assert.deepEqual(row.b1,row.b2);
const original={...p,sigma:2.5};
for(const k of ['r','mu1','mu2','q1','q2','cmin','cmax','dc'])original[k]*=6.25;
const originalResult=solve(original);
assert.ok(originalResult.worstResidual<1e-7);
assert.deepEqual(originalResult.levels[0].b1,result.levels[0].b1);
assert.deepEqual(originalResult.levels[0].b2,result.levels[0].b2);
for(const drift of [-10,-1,0,1,10]){
  const [l,r]=stencil(drift,.1);assert.ok(l>=0&&r>=0);
}
console.log('PASS: coupled HJB, two-band example, symmetric limit, volatility scaling, and monotone stencil');

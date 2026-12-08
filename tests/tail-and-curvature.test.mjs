import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixedRate,solve,stencil} from '../js/math/solver.js';
import {continuesAt,curvatureSlice,gapAt} from '../js/math/solution-data.js';

const config=JSON.parse(readFileSync(new URL('../config/defaults.json',import.meta.url),'utf8'));
const limits=config.computation.limits;
const p={...config.presets.find(row=>row.cmin===11.5&&row.cmax===20),dx:.1,dc:.1};
const compact={compact:true};
const small=solve({...p,xmax:30},undefined,limits,compact);
const full=solve({...p,xmax:140},undefined,limits,compact);
assert.equal(small.automaticExtension,true);
assert.equal(small.tailCertifiedAt,full.tailCertifiedAt);
assert.ok(full.tailCertifiedAt>30&&full.tailCertifiedAt<140);
assert.ok(full.worstResidual<1e-8);

let gapSamples=0;
for(let k=0;k<small.nC;k++)for(const r of [1,2]) {
  const row=small.levels[k];
  assert.equal(row['gap'+r],undefined);
  gapSamples+=row['runs'+r].reduce((n,run)=>n+run.gap.length,0);
  for(let j=0;j<=small.nX;j++) {
    assert.equal(gapAt(row,r,j),gapAt(full.levels[k],r,j));
    assert.equal(continuesAt(row,r,j),continuesAt(full.levels[k],r,j));
  }
}
assert.ok(gapSamples<2*(small.nX+1)*small.nC);
const limited=solve({...p,xmax:20},undefined,{...limits,maxSpatialSteps:300},compact);
assert.equal(limited.tailCertifiedAt,null);

// Check the omitted boundary node independently with reconstructed values.
const top=fixedRate(p);
const x=j=>j*full.dx;
for(let k of [0,Math.floor(full.nC/2),full.nC-1])for(const i of [1,2]) {
  const c=full.levels[k].c,j=full.solveNX;
  const value=(r,j)=>top.value(x(j),r-1)+full.dc*
    full.levels.slice(k).reduce((sum,row)=>sum+gapAt(row,r,j),0);
  const generator=(v,rate)=> {
    const [left,right]=stencil(p['mu'+i]-rate,full.dx,p['sigma'+i]);
    return left*(v(i,j-1)-v(i,j))+right*(v(i,j+1)-v(i,j))+
      p['q'+i]*(v(3-i,j)-v(i,j))-p['r'+i]*v(i,j)+rate;
  };
  assert.equal(value(i,j),top.value(x(j),i-1));
  const defect=generator((r,j)=>top.value(x(j),r-1),p.cmax);
  assert.ok(generator(value,c)-defect<=1e-8);
}

const cap=curvatureSlice(full,full.nC);
for(let j of [0,1,100,full.nX])
  assert.equal(cap.curvature2[j],top.curvature(x(j),1));
assert.deepEqual(cap.boundaries2,[]);
const slice=curvatureSlice(full,0);
assert.ok(slice.currentBoundaries2.length>=2);
for(const boundary of slice.boundaries2) {
  const j=Math.round(boundary/full.dx+.5);
  assert.ok(Number.isNaN(slice.curvature2[j-1])&&Number.isNaN(slice.curvature2[j]));
}
assert.equal(slice.curvature2[full.solveNX+2],top.curvature(x(full.solveNX+2),1));

const alwaysAct=solve({...p,mu1:-15,mu2:-12,cmin:0,cmax:2,dc:.2,xmax:6},
  undefined,limits,compact);
assert.equal(alwaysAct.inheritedRows,alwaysAct.nC);
assert.equal(alwaysAct.policyTotal,0);
console.log('PASS: verified tail, viewport invariance, compact gaps, analytic curvature, and all-action shortcut');

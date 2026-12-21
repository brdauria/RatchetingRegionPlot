import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {automaticRegionMax,regionViewports} from '../js/ui/region-viewport.js';
import {solve} from '../js/math/solver.js';
const config=JSON.parse(readFileSync(new URL('../config/defaults.json',import.meta.url),'utf8'));

test('automatic and explicit ranges are independent; combined uses a common range',()=>{
  const solution={xmax:140,dx:.025,levels:[{segments1:[[1,1461]],segments2:[[1,24],[63,522]]},{segments1:[[1,4845]],segments2:[[1,30]]}]};
  let views=regionViewports(solution);
  assert.ok(views.one.max>121.125 && views.one.max<=140);
  assert.ok(views.two.max>13.05 && views.two.max<20);
  assert.equal(views.combined.max,views.one.max);
  views=regionViewports(solution,{one:'130',two:'30'});
  assert.deepEqual([views.one.max,views.two.max,views.combined.max],[130,30,130]);
  views=regionViewports(solution,{one:'130',two:'30',combined:'100'});
  assert.deepEqual([views.one.max,views.two.max,views.combined.max],[130,30,100]);
  views=regionViewports(solution,{one:'200',two:'-1'});
  assert.equal(views.one.max,140);assert.match(views.one.message,/Limited/);
  assert.equal(views.two.max,automaticRegionMax(solution,2));assert.match(views.two.message,/positive/);
  assert.equal(automaticRegionMax({...solution,levels:[{segments2:[]}]},2),140);
});
test('Detached band preset automatically reveals both free boundary and detached band',()=>{
  const {name,description,...p}=config.presets.find(p=>p.name==='Detached band');
  const solution=solve(p,undefined,config.computation.limits,{compact:true});
  const views=regionViewports(solution);
  assert.ok(views.one.max>121 && views.one.max<=140);
  assert.ok(views.two.max>13 && views.two.max<20);
  assert.equal(solution.summary.maxBands2,2);
  console.log('Detached band preset automatic ranges:',views.one.max,views.two.max,views.combined.max);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {curvaturePanel,curvatureDAT,curvatureTikz} from '../js/ui/curvature-export.js';

const snapshot={
  solution:{dx:1,dc:.25,nC:2,params:{cmin:1,cmax:1.5},levels:[{c:1},{c:1.25}]},
  k:1,view:{xmin:1,xmax:7},
  data:{
    curvature1:Float64Array.from([9,-2,-1,NaN,NaN,1,2,NaN,9]),
    curvature2:Float64Array.from([9,NaN,-.3,NaN,-.2,-.1,NaN,NaN,9]),
    boundaries1:[3.5],currentBoundaries1:[3.5],
    boundaries2:[2.5,6.5],currentBoundaries2:[]
  }
};

test('curvature exports preserve the viewport, missing stencils and boundary samples',()=>{
  const p=curvaturePanel(snapshot,1);
  assert.deepEqual(p.points.map(q=>q.x),[1,2,3,4,5,6,7]);
  assert.ok(Number.isNaN(p.points[2].value));
  assert.deepEqual(p.boundaries[0],{x:3.5,current:true,left:{x:2,value:-1},right:{x:5,value:1}});
  assert.deepEqual(p.markers.map(q=>q.x),[2,5]);
  const dat=curvatureDAT(snapshot);
  assert.ok(dat.includes('x Vxx1 Vxx2\n'));
  assert.ok(dat.includes('3 nan nan\n'));
  assert.ok(dat.includes('# boundary 1 3.5 current 2 -1 5 1'));
  assert.ok(!dat.includes('\n8 '));
});

test('TikZ uses black lines, open markers, gaps and distinct boundary styles',()=>{
  const tex=curvatureTikz(snapshot);
  assert.equal((tex.match(/\\begin\{axis\}/g)||[]).length,2);
  assert.ok(tex.includes('unbounded coords=jump'));
  assert.ok(tex.includes('(3,nan)'));
  assert.ok(tex.includes('densely dashed'));
  assert.ok(tex.includes('densely dotted'));
  assert.ok(tex.includes('mark=o'));
  assert.ok(tex.includes('xmin=1, xmax=7'));
  assert.ok(tex.includes('c=1.25'));
  assert.ok(!/blue|orange|red,/.test(tex));
  const single=curvatureTikz(snapshot,[2]);
  assert.equal((single.match(/\\begin\{axis\}/g)||[]).length,1);
  assert.ok(single.includes('Regime 2'));
  assert.ok(!single.includes('Regime 1'));
  assert.ok(curvatureDAT(snapshot,[2]).includes('x Vxx2\n'));
  assert.ok(!curvatureDAT(snapshot,[2]).includes('Vxx1'));
  assert.ok(curvaturePanel(snapshot,2).markers.some(q=>q.x===2));
});

test('empty visible samples and analytic cap are safe',()=>{
  const empty={...snapshot,view:{xmin:3.1,xmax:3.2}};
  assert.ok(curvatureTikz(empty,[1]).includes('No curvature samples in view'));
  assert.ok(curvatureDAT(empty,[1]).endsWith('x Vxx1\n'));
  const cap={...snapshot,k:2};
  assert.ok(curvatureTikz(cap,[1]).includes('c=1.5'));
});

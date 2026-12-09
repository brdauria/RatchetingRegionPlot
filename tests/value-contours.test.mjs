import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {solve,fixedRate} from '../js/math/solver.js';
import {gapAt} from '../js/math/solution-data.js';
import {valueGrid,visibleValueMax,contourLevels,contourPaths} from '../js/math/value-contours.js';
const config=JSON.parse(readFileSync(new URL('../config/defaults.json',import.meta.url),'utf8'));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10*Math.max(1,Math.abs(a),Math.abs(b)),`${a} != ${b}`);

test('reconstructs actual values from dense and compact gaps, including the analytic cap',()=>{
  const p={...config.defaults,xmax:30};
  const dense=solve(p),compact=solve(p,undefined,config.computation.limits,{compact:true}),cap=fixedRate(p);
  for(const r of [1,2]){
    const a=valueGrid(dense,r),b=valueGrid(compact,r);
    assert.deepEqual(a,b);assert.equal(a.length,dense.nC+1);
    for(let k=0;k<=dense.nC;k++){
      assert.equal(a[k][0],0);
      for(let j=0;j<=dense.nX;j++){
        if(k===dense.nC)close(a[k][j],cap.value(j*dense.dx,r-1));
        else close(a[k][j]-a[k+1][j],dense.dc*gapAt(dense.levels[k],r,j));
      }
    }
  }
});
test('level spacing, limits, and input validation',()=>{
  assert.deepEqual(contourLevels(100,{count:4}),[20,40,60,80]);
  assert.deepEqual(contourLevels(100,{count:4,first:5,step:10}),[5,15,25,35]);
  assert.deepEqual(contourLevels(100,{scale:'log',count:10,first:1,step:10}),[1,10]);
  const log=contourLevels(100,{scale:'log',count:4});
  close(log[0],1);close(log[1]/log[0],log[3]/log[2]);
  assert.deepEqual(contourLevels(100,{first:101}),[]);
  assert.throws(()=>contourLevels(100,{scale:'log',step:1}),/ratio/);
  assert.throws(()=>contourLevels(100,{count:41}),/40/);
});
test('visible range uses the interpolated right edge and independent regime maxima',()=>{
  const a=[[0,10,20],[0,8,18]],b=[[0,1,2],[0,0.8,1.8]];
  assert.equal(visibleValueMax(a,1.5),15);
  assert.equal(visibleValueMax(b,1.5),1.5);
  assert.equal(visibleValueMax(a,2),20);
  assert.equal(visibleValueMax(b,0),0);
  for(const scale of ['linear','log']){
    const la=contourLevels(visibleValueMax(a,1.5),{count:8,scale});
    const lb=contourLevels(visibleValueMax(b,1.5),{count:8,scale});
    assert.equal(la.length,8);assert.equal(lb.length,8);
    for(let i=0;i<8;i++){
      close(la[i],10*lb[i]);
      assert.ok(contourPaths(a,la[i]).length);
      assert.ok(contourPaths(b,lb[i]).length);
    }
  }
});
test('marching squares joins crossings at actual grid nodes and handles plateaus',()=>{
  const rows=Array.from({length:5},(_,k)=>Array.from({length:6},(_,j)=>j-k/2));
  const paths=contourPaths(rows,2.25);
  assert.equal(paths.length,1);
  for(const [j,k] of paths[0])close(j-k/2,2.25);
  const endpoints=[paths[0][0],paths[0].at(-1)].sort((a,b)=>a[1]-b[1]);
  assert.deepEqual(endpoints,[[2.25,0],[4.25,4]]);
  assert.deepEqual(contourPaths([[0,1,1],[0,1,1]],1),[[[1,0],[1,1]]]);
  assert.deepEqual(contourPaths([[2,2],[2,2]],2),[]);
  assert.equal(contourPaths([[0,2],[2,0]],1).length,2);
});

test('canvas drawing integrates value contours into separate and combined region views',async()=>{
  const {model}=await import('../js/ui/state.js');
  const {drawRegion,drawRegionOverlay,CONTOUR_STYLES}=await import('../js/ui/charts.js');
  const p={...config.defaults,xmax:30,dx:.23};
  model.solution=solve(p,undefined,config.computation.limits,{compact:true});
  const calls=[];
  const context=()=>new Proxy({}, {get(target,key){
    if(key in target)return target[key];
    if(key==='measureText')return text=>({width:text.length*5});
    return (...args)=>calls.push([key,...args]);
  },set(target,key,value){calls.push(['set',key,value]);target[key]=value;return true;}});
  const canvas=()=>({style:{},getBoundingClientRect:()=>({width:700}),getContext:context});
  const nodes={map1:canvas(),map2:canvas(),mapOverlay:canvas(),viewXone:{value:'30'},viewXtwo:{value:'30'},viewXcombined:{value:''},showReference:{checked:false},
    showContours:{checked:true},overlapRegimes:{checked:false},contourInfo:{textContent:''},
    contourScale:{value:'linear'},contourCount:{value:'8',validity:{}},contourFirst:{value:'',validity:{}},contourStep:{value:'',validity:{}},contourFirst2:{value:'',validity:{}},contourStep2:{value:'',validity:{}}};
  globalThis.document={getElementById:id=>nodes[id],createElement:()=>canvas()};globalThis.window={devicePixelRatio:1};
  try{
    drawRegion('map1',1);
    const full=nodes.contourInfo.textContent;
    assert.match(full,/Regime 1: 8 levels/);assert.match(full,/Regime 2: 8 levels/);
    const readMax=info=>[...info.matchAll(/visible max ([\d.]+)/g)].map(m=>Number(m[1]));
    const fullMax=readMax(full);assert.notEqual(fullMax[0],fullMax[1]);
    nodes.viewXtwo.value='15';calls.length=0;drawRegion('map2',2);
    const zoom=nodes.contourInfo.textContent,zoomMax=readMax(zoom);
    assert.match(zoom,/Regime 1: 8 levels/);assert.match(zoom,/Regime 2: 8 levels/);
    assert.equal(zoomMax[0],fullMax[0]);assert.ok(zoomMax[1]<fullMax[1]);
    assert.ok(calls.some(([name,label])=>name==='fillText'&&label==='15'));
    nodes.viewXone.value='20';calls.length=0;drawRegion('map1',1);
    const separate=readMax(nodes.contourInfo.textContent);
    assert.ok(separate[0]<fullMax[0]);assert.equal(separate[1],zoomMax[1]);
    assert.ok(calls.some(([name,label])=>name==='fillText'&&label==='20'));
    nodes.overlapRegimes.checked=true;calls.length=0;drawRegionOverlay();
    const combined=readMax(nodes.contourInfo.textContent);
    assert.equal(combined[0],separate[0]);assert.ok(combined[1]>separate[1]);
    assert.ok(calls.some(([name,label])=>name==='fillText'&&label==='20'));
    nodes.viewXcombined.value='25';calls.length=0;drawRegionOverlay();
    assert.ok(readMax(nodes.contourInfo.textContent).every((v,i)=>v>combined[i]));
    assert.ok(calls.some(([name,label])=>name==='fillText'&&label==='25'));
    for(const {color} of CONTOUR_STYLES){
      assert.ok(calls.some(([type,key,value])=>type==='set'&&key==='strokeStyle'&&value===color));
    }
    assert.ok(calls.some(([name])=>name==='lineTo'));
    assert.ok(calls.some(([name])=>name==='stroke'));
    calls.length=0;nodes.showContours.checked=false;drawRegion('map1',1);
    assert.ok(!calls.some(([name])=>name==='lineTo'));
    nodes.showContours.checked=true;nodes.overlapRegimes.checked=true;nodes.contourScale.value='log';
    nodes.contourFirst.value='2';nodes.contourStep.value='1.6';calls.length=0;
    drawRegionOverlay();assert.match(nodes.contourInfo.textContent,/ratio 1.6/);
    assert.ok(calls.some(([name,args])=>name==='setLineDash'&&args.length===2));
    nodes.contourStep.value='1';calls.length=0;drawRegionOverlay();
    assert.match(nodes.contourInfo.textContent,/exceed 1/);
    assert.match(nodes.contourInfo.textContent,/Regime 2: 8 levels/);
    assert.ok(calls.some(([name])=>name==='lineTo'));
    nodes.contourStep2.value='1';calls.length=0;drawRegionOverlay();
    assert.ok(!calls.some(([name])=>name==='lineTo'));
  }finally{delete globalThis.document;delete globalThis.window;model.solution=null;}
});

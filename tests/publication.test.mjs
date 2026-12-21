import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {axisTicks,publicationScene,publicationPDF,publicationPNG,renderPublicationCanvas,PUBLICATION_COLORS} from '../js/ui/publication.js';
import {regionViewports} from '../js/ui/region-viewport.js';
import {solve} from '../js/math/solver.js';
const config=JSON.parse(readFileSync(new URL('../config/defaults.json',import.meta.url),'utf8'));
const solution={xmax:140,dx:1,nC:2,params:{cmin:11.5,cmax:20},levels:[{c:11.5,segments1:[[1,36]],segments2:[[1,1],[3,12]],b1:[[1,36]],b2:[[1,1],[3,12]]},{c:15.75,segments1:[[1,121]],segments2:[[1,1]],b1:[[1,121]],b2:[[1,1]]}],dc:4.25};
const views=regionViewports(solution,{one:'130',two:'30'});

test('publication axes use nice ticks, independent limits and the reference colors',()=>{
  assert.deepEqual(axisTicks(0,130),[0,25,50,75,100,125]);
  assert.deepEqual(axisTicks(0,30),[0,5,10,15,20,25,30]);
  assert.deepEqual(axisTicks(11.5,20,true),[11.5,14,16,18,20]);
  const scene=publicationScene(solution,views),texts=scene.commands.filter(c=>c.type==='text').map(c=>c.text);
  for(const s of ['(a) Regime 1','(b) Regime 2','125','30','Continuation','Action'])assert.ok(texts.includes(s));
  const colors=scene.commands.filter(c=>c.type==='rects').map(c=>c.color);
  assert.ok(colors.includes('#2d6596')&&colors.includes('#f2c690'));
  assert.deepEqual(PUBLICATION_COLORS,{continuation:'#2d6596',action:'#f2c690'});
  const pdf=new TextDecoder().decode(publicationPDF(scene));
  assert.match(pdf,/\/BaseFont \/Times-Roman/);assert.match(pdf,/\/BaseFont \/Times-Italic/);
  assert.doesNotMatch(pdf,/\/Subtype \/Image/);
  const xref=Number(pdf.match(/startxref\n(\d+)/)[1]);assert.equal(pdf.slice(xref,xref+4),'xref');
  const offsets=pdf.slice(xref).split('\n').slice(3,9);
  offsets.forEach((s,i)=>assert.ok(pdf.slice(Number(s.slice(0,10))).startsWith(`${i+1} 0 obj`)));
  assert.match(pdf,/\(Continuation\) Tj/);
});
test('publication preserves overlay classes, distinct contour styles and pinned boundaries',()=>{
  const sol={...solution,levels:[{...solution.levels[0],segments1:[[5,36]],segments2:[[1,8]]},solution.levels[1]]};
  const contours={states:[{paths:[{level:10,paths:[[[6,0],[7,2]]]}]},{paths:[{level:20,paths:[[[12,0],[13,2]]]}]}]};
  const scene=publicationScene(sol,views,{combined:true,contours,pinned:sol});
  const colors=new Set(scene.commands.filter(c=>c.type==='rects').map(c=>c.color));assert.ok(colors.size>=4);
  const lines=scene.commands.filter(c=>c.type==='paths');assert.ok(lines.some(c=>c.color==='#004d40'&&!c.dash.length));assert.ok(lines.some(c=>c.color==='#94135b'&&c.dash.length));
  const texts=scene.commands.filter(c=>c.type==='text').map(c=>c.text);assert.ok(texts.includes('Only Regime 1 continues'));assert.ok(texts.includes('White lines: pinned boundaries'));
  const calls=[],ctx=new Proxy({}, {get(t,k){return t[k]??((...args)=>calls.push([k,...args]));},set(t,k,v){t[k]=v;return true;}});
  const canvas={getContext:()=>ctx};renderPublicationCanvas(scene,canvas);
  assert.equal(canvas.width,Math.round(520*300/72));assert.equal(canvas.height,Math.round(scene.height*300/72));
  assert.ok(calls.some(([f])=>f==='clip'));assert.ok(calls.some(([f,t])=>f==='fillText'&&t==='Regimes 1 and 2'));
  assert.ok(calls.some(([f,d])=>f==='setLineDash'&&d.length===2));
});
test('PNG export records 300 dpi without duplicating resolution chunks',async()=>{
  const tiny=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgV8AAAAASUVORK5CYII=','base64');
  const blob=await publicationPNG(await publicationPNG(new Blob([tiny])));
  const bytes=Buffer.from(await blob.arrayBuffer()),i=bytes.indexOf('pHYs');
  assert.ok(i>0);assert.equal(bytes.lastIndexOf('pHYs'),i);assert.equal(bytes.readUInt32BE(i+4),11811);assert.equal(bytes.readUInt32BE(i+8),11811);assert.equal(bytes[i+12],1);
});
test('Detached band preset export is vector and uses the two requested axes',()=>{
  const p=config.presets.find(p=>p.name==='Detached band');
  const sol=solve(p,undefined,config.computation.limits,{compact:true}),v=regionViewports(sol,{one:'130',two:'30'});
  const scene=publicationScene(sol,v),pdf=publicationPDF(scene);assert.ok(pdf.length>10000);assert.ok(pdf.length<200000);
  assert.ok(scene.commands.some(c=>c.type==='rects'&&c.color===PUBLICATION_COLORS.continuation&&c.rects.length>340));
});

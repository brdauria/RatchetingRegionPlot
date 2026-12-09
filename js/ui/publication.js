// A single, device-independent scene for the publication PNG and vector PDF.
// Coordinates and type sizes are in PDF points. No external fonts or libraries.
export const PUBLICATION_COLORS={continuation:'#2d6596',action:'#f2c690'};
const BLACK='#000000',WHITE='#ffffff';
const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round((1-t)*parseInt(a.slice(i,i+2),16)+t*parseInt(b.slice(i,i+2),16)).toString(16).padStart(2,'0')).join('');
const BLUE=PUBLICATION_COLORS.continuation,ORANGE=PUBLICATION_COLORS.action;
const fills=[ORANGE,mix(BLUE,ORANGE,.6),mix(ORANGE,BLUE,.6),BLUE];
const contourStyles=[{color:'#004d40',dash:[]},{color:'#94135b',dash:[3,2]}];
// Standard PDF Times font advance widths, for consistent alignment across formats.
const widths=[250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541];
const italicWidths=[250,333,420,500,500,833,778,214,333,333,500,675,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,675,675,675,500,920,611,611,667,722,611,611,722,722,333,444,667,556,833,667,722,611,722,611,500,556,722,611,833,611,556,556,389,278,389,422,500,333,500,500,444,500,444,278,500,500,278,278,444,278,722,500,500,500,500,389,389,278,500,444,667,444,444,389,400,275,400,541];
const textWidth=(s,size,italic=false)=>Array.from(s).reduce((a,c)=>a+((italic?italicWidths:widths)[c.charCodeAt(0)-32]??500),0)*size/1000;
const fmt=v=>Number(v.toPrecision(10)).toString();
const valueLabel=v=>Number(v.toPrecision(5)).toString();
function niceStep(span){const raw=span/5,power=10**Math.floor(Math.log10(raw));return [1,2,2.5,5,10].map(v=>v*power).reduce((a,b)=>Math.abs(Math.log(b/raw))<Math.abs(Math.log(a/raw))?b:a);}
export function axisTicks(min,max,includeMax=false){
  const step=niceStep(max-min),ticks=[min];
  if(!(step>0&&Number.isFinite(step)))return ticks;
  const first=Math.ceil(min/step-1e-10),last=Math.floor(max/step+1e-10);
  for(let n=first;n<=last&&n-first<20;n++){
    const v=n*step;
    if(v-min<.32*step||v>max+step*1e-9||(includeMax&&max-v<.32*step))continue;
    ticks.push(v);
  }
  if(includeMax&&max>min)ticks.push(max);
  return ticks;
}
function addText(commands,text,x,y,{size=10,align='left',italic=false,color=BLACK,rotation=0}={}){
  const w=textWidth(text,size,italic);const shift=align==='center'?-w/2:align==='right'?-w:0;
  commands.push({type:'text',text,x:x+shift*Math.cos(rotation),y:y+shift*Math.sin(rotation),size,italic,color,rotation});
}
function mathTitle(commands,base,variable,x,y,rotation=0){
  const size=10.6,w=textWidth(base,size)+textWidth(variable,size,true);
  const start=-w/2;
  for(const [text,offset,italic] of [[base,start,false],[variable,start+textWidth(base,size),true]]){
    addText(commands,text,x+offset*Math.cos(rotation),y+offset*Math.sin(rotation),{size,italic,rotation});
  }
}
const line=(commands,points,color=BLACK,width=.65,dash=[])=>commands.push({type:'line',points,color,width,dash});
const rect=(commands,x,y,w,h,color)=>commands.push({type:'rects',rects:[[x,y,w,h]],color});
// Split rows into non-overlapping classification intervals. Adjacent rectangles
// of a color are filled in one compound path, avoiding alpha/compositing seams.
function regionRects(solution,vmax,regimes,box){
  const groups=[[],[],[],[]],{x,y,w,h}=box,dy=h/solution.nC,sx=w*solution.dx/vmax;
  for(let k=0;k<solution.nC;k++){
    const row=solution.levels[k],events=[];
    for(const regime of regimes){
      const bit=1<<(regime-1);
      for(const [a,b] of row['segments'+regime]){
        const l=Math.max(0,Math.min(w,(a-.5)*sx)),r=Math.max(0,Math.min(w,(b+.5)*sx));
        if(r>l)events.push([l,bit],[r,-bit]);
      }
    }
    events.sort((a,b)=>a[0]-b[0]);
    let pos=0,mask=0;const top=y+h-(k+1)*dy;
    for(const [edge,delta] of events){if(edge>pos&&mask)groups[mask].push([x+pos,top,edge-pos,dy]);mask+=delta;pos=edge;}
    if(pos<w&&mask)groups[mask].push([x+pos,top,w-pos,dy]);
  }
  return groups;
}
function drawPanel(commands,solution,box,vmax,regimes,{contours,pinned,showY,title}){
  const {x,y,w,h}=box,bottom=y+h,combined=regimes.length===2;
  const groups=regionRects(solution,vmax,regimes,box);
  // Use one solid action background; the continuation paths cover it.
  rect(commands,x,y,w,h,ORANGE);
  for(let m=1;m<4;m++)if(groups[m].length)commands.push({type:'rects',rects:groups[m],color:combined?fills[m]:BLUE});
  commands.push({type:'clip',box});
  if(pinned){
    const dy=h/solution.nC;
    for(const regime of regimes)for(let k=0;k<solution.nC;k++){
      const c=solution.levels[k].c,index=Math.max(0,Math.min(pinned.nC-1,Math.round((c-pinned.params.cmin)/pinned.dc)));
      const bands=pinned.levels[index]['b'+regime],py=bottom-(k+.5)*dy;
      for(const band of bands)for(const edge of band){const px=x+w*edge/vmax;if(px>x&&px<x+w)line(commands,[[px,py-dy*.45],[px,py+dy*.45]],'#ffffff',.9);}
    }
  }
  const placed=[];
  const labelGroups=[];
  if(contours)for(const regime of regimes){
    const {color,dash}=contourStyles[regime-1],style=combined?dash:[],candidates=[];
    for(const {level,paths} of contours.states[regime-1].paths){
      const mapped=paths.map(path=>path.map(([j,k])=>[x+j*solution.dx*w/vmax,bottom-k*h/solution.nC]));
      if(mapped.length){commands.push({type:'paths',paths:mapped,color:WHITE,width:1.55,dash:style},{type:'paths',paths:mapped,color,width:.82,dash:style});}
      for(const path of mapped)for(const t of (combined&&regime===2?[.7,.85,.55,.35,.15]:[.3,.15,.45,.65,.85])){
        const point=path[Math.round(t*(path.length-1))];if(point)candidates.push({level,point});
      }
    }
    labelGroups.push({color,candidates});
  }
  for(const {color,candidates} of labelGroups){
    const labeled=new Set();
    for(const {level,point:[px,py]} of candidates){
      if(labeled.has(level))continue;
      const label=valueLabel(level),lw=textWidth(label,7.2)+3,lh=9;
      const r=[px-lw/2,py-lh/2,px+lw/2,py+lh/2];
      if(r[0]<x+1||r[2]>x+w-1||r[1]<y+1||r[3]>bottom-1||placed.some(p=>r[0]<p[2]+2&&r[2]>p[0]-2&&r[1]<p[3]+2&&r[3]>p[1]-2))continue;
      rect(commands,r[0],r[1],lw,lh,WHITE);addText(commands,label,px,py+2.4,{size:7.2,align:'center',color});placed.push(r);labeled.add(level);
    }
  }
  commands.push({type:'unclip'});
  line(commands,[[x,y],[x+w,y],[x+w,bottom],[x,bottom],[x,y]]);
  for(const v of axisTicks(0,vmax)){
    const px=x+w*v/vmax;line(commands,[[px,bottom],[px,bottom+3.4]]);addText(commands,fmt(v),px,bottom+14,{align:'center',size:10});
  }
  const {cmin,cmax}=solution.params;
  for(const v of axisTicks(cmin,cmax,true)){
    const py=bottom-h*(v-cmin)/(cmax-cmin);line(commands,[[x-3.4,py],[x,py]]);
    if(showY)addText(commands,fmt(v),x-6,py+3.2,{align:'right',size:10});
  }
  addText(commands,title,x+w/2,y-6,{align:'center',size:12});
  mathTitle(commands,'Surplus ','x',x+w/2,bottom+28);
  if(showY)mathTitle(commands,'Dividend rate ','c',12,y+h/2,-Math.PI/2);
}
function legendRow(commands,items,y,width){
  const size=10,gap=20,sw=20,spacing=7;
  const total=items.reduce((a,item)=>a+sw+spacing+textWidth(item.label,size),0)+gap*(items.length-1);
  let x=(width-total)/2;
  for(const item of items){
    if(item.line)line(commands,[[x,y-3.2],[x+sw,y-3.2]],item.color,1.1,item.dash??[]);
    else rect(commands,x,y-7,sw,7,item.color);
    addText(commands,item.label,x+sw+spacing,y,{size});x+=sw+spacing+textWidth(item.label,size)+gap;
  }
}
export function publicationScene(solution,views,{combined=false,contours=null,pinned=null}={}){
  const width=520,commands=[];
  const bottom=196,top=22,left=45,right=508;
  if(combined)drawPanel(commands,solution,{x:left,y:top,w:right-left,h:bottom-top},views.combined.max,[1,2],{contours,pinned,showY:true,title:'Regimes 1 and 2'});
  else{
    const w=216;
    drawPanel(commands,solution,{x:left,y:top,w,h:bottom-top},views.one.max,[1],{contours,pinned,showY:true,title:'(a) Regime 1'});
    drawPanel(commands,solution,{x:right-w,y:top,w,h:bottom-top},views.two.max,[2],{contours,pinned,showY:false,title:'(b) Regime 2'});
  }
  let y=238;
  if(combined){
    legendRow(commands,[{color:fills[3],label:'Both continue'},{color:fills[0],label:'Both act'}],y,width);y+=14;
    legendRow(commands,[{color:fills[1],label:'Only Regime 1 continues'},{color:fills[2],label:'Only Regime 2 continues'}],y,width);
  }else legendRow(commands,[{color:BLUE,label:'Continuation'},{color:ORANGE,label:'Action'}],y,width);
  if(contours){y+=15;legendRow(commands,[{color:contourStyles[0].color,line:true,label:'Regime 1 value contours'},{color:contourStyles[1].color,line:true,dash:combined?contourStyles[1].dash:[],label:'Regime 2 value contours'}],y,width);}
  if(pinned){y+=15;legendRow(commands,[{color:'#666666',line:true,dash:[2,2],label:'White lines: pinned boundaries'}],y,width);}
  return {width,height:y+12,commands};
}

// Draw the same geometry to a high-resolution canvas. PDF uses standard Times
// fonts; Times New Roman (or the system serif fallback) is their PNG equivalent.
export function renderPublicationCanvas(scene,canvas,scale=300/72){
  canvas.width=Math.round(scene.width*scale);canvas.height=Math.round(scene.height*scale);
  const ctx=canvas.getContext('2d');ctx.setTransform(scale,0,0,scale,0,0);ctx.fillStyle=WHITE;ctx.fillRect(0,0,scene.width+1,scene.height+1);
  ctx.lineJoin='round';ctx.lineCap='butt';
  for(const c of scene.commands){
    if(c.type==='rects'){ctx.beginPath();for(const r of c.rects)ctx.rect(...r);ctx.fillStyle=c.color;ctx.fill();}
    else if(c.type==='line'||c.type==='paths'){
      ctx.beginPath();for(const path of c.paths??[c.points])path.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      ctx.strokeStyle=c.color;ctx.lineWidth=c.width;ctx.setLineDash(c.dash);ctx.stroke();
    }else if(c.type==='clip'){ctx.save();ctx.beginPath();const {x,y,w,h}=c.box;ctx.rect(x,y,w,h);ctx.clip();}
    else if(c.type==='unclip')ctx.restore();
    else if(c.type==='text'){
      ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.rotation);ctx.font=`${c.italic?'italic ':''}${c.size}px "Times New Roman", "Liberation Serif", serif`;ctx.fillStyle=c.color;ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillText(c.text,0,0);ctx.restore();
    }
  }
  return canvas;
}

// Minimal, standards-compatible PDF writer. All graphics and text are vector;
// standard Times fonts keep the application offline and dependency-free.
const num=v=>String(Number(v.toFixed(5)));
const rgb=hex=>[1,3,5].map(i=>num(parseInt(hex.slice(i,i+2),16)/255)).join(' ');
const esc=s=>s.replace(/[\\()]/g,'\\$&');
export function publicationPDF(scene){
  const H=scene.height,ops=['1 J 1 j'];
  const pathOps=path=>path.map(([x,y],i)=>`${num(x)} ${num(H-y)} ${i?'l':'m'}`).join('\n');
  const pdfRect=([x,y,w,h])=>`${num(x)} ${num(H-y-h)} ${num(w)} ${num(h)} re`;
  for(const c of scene.commands){
    if(c.type==='rects'){ops.push(`${rgb(c.color)} rg`);for(const r of c.rects)ops.push(pdfRect(r));ops.push('f');}
    else if(c.type==='line'||c.type==='paths'){ops.push(`${rgb(c.color)} RG ${num(c.width)} w [${c.dash.map(num).join(' ')}] 0 d`);for(const path of c.paths??[c.points])ops.push(pathOps(path));ops.push('S');}
    else if(c.type==='clip'){const {x,y,w,h}=c.box;ops.push('q',pdfRect([x,y,w,h]),'W n');}
    else if(c.type==='unclip')ops.push('Q');
    else if(c.type==='text'){
      const a=num(Math.cos(c.rotation)),b=num(-Math.sin(c.rotation)),d=num(Math.sin(c.rotation));
      ops.push(`BT /${c.italic?'F2':'F1'} ${num(c.size)} Tf ${rgb(c.color)} rg ${a} ${b} ${d} ${a} ${num(c.x)} ${num(H-c.y)} Tm (${esc(c.text)}) Tj ET`);
    }
  }
  const stream=ops.join('\n')+'\n';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${scene.width} ${scene.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>',`<< /Length ${stream.length} >>\nstream\n${stream}endstream`];
  let pdf='%PDF-1.4\n',offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=`${i+1} 0 obj\n${obj}\nendobj\n`;});
  const xref=pdf.length;
  pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>`${String(o).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

// Browsers normally tag canvas PNGs as 96 dpi. Replace/insert pHYs so that
// the publication PNG opens at the same physical size as the PDF (300 dpi).
export async function publicationPNG(blob,dpi=300){
  const source=new Uint8Array(await blob.arrayBuffer());
  const view=new DataView(source.buffer),parts=[source.subarray(0,8)];
  const chunk=new Uint8Array(21),dv=new DataView(chunk.buffer),ppm=Math.round(dpi/.0254);
  dv.setUint32(0,9);chunk.set([112,72,89,115],4); // pHYs
  dv.setUint32(8,ppm);dv.setUint32(12,ppm);chunk[16]=1;
  let crc=0xffffffff;
  for(const byte of chunk.subarray(4,17)){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  dv.setUint32(17,(crc^0xffffffff)>>>0);
  for(let i=8;i+12<=source.length;){
    const len=view.getUint32(i),end=i+len+12;
    if(end>source.length)throw Error('Invalid PNG chunk.');
    const type=String.fromCharCode(...source.subarray(i+4,i+8));
    if(type!=='pHYs')parts.push(source.subarray(i,end));
    if(type==='IHDR')parts.push(chunk);
    i=end;
  }
  return new Blob(parts,{type:'image/png'});
}

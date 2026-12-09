// View-only ranges. The stored numerical grid is never extended by zooming.
export function automaticRegionMax(solution,regime){
  let last=0;
  for(const row of solution.levels){
    const segments=row['segments'+regime];
    if(segments.length)last=Math.max(last,segments.at(-1)[1]);
  }
  if(!last)return solution.xmax;
  const target=Math.max((last+.5)*solution.dx*1.1,10*solution.dx);
  // Round up to two significant digits for convenient plot limits.
  const unit=10**(Math.floor(Math.log10(target))-1);
  return Math.min(solution.xmax,Math.ceil(target/unit)*unit);
}

export function resolveRegionMax(solution,raw,automatic){
  const text=String(raw??'').trim();
  if(!text)return {max:automatic,message:''};
  const requested=Number(text);
  if(!Number.isFinite(requested)||requested<=0)
    return {max:automatic,message:'Enter a positive limit or leave blank for Auto.'};
  if(requested>solution.xmax)
    return {max:solution.xmax,message:'Limited to the computed display domain.'};
  return {max:requested,message:''};
}

export function regionViewports(solution,settings={}){
  const one=resolveRegionMax(solution,settings.one,automaticRegionMax(solution,1));
  const two=resolveRegionMax(solution,settings.two,automaticRegionMax(solution,2));
  const combined=resolveRegionMax(solution,settings.combined,Math.max(one.max,two.max));
  return {one,two,combined};
}

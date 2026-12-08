import {solve} from './solver.js';
import {checkSweepLimits,DEFAULT_LIMITS} from './limits.js';
self.onmessage=function(evt){
  const {id,kind,params,lo,hi,n,limits}=evt.data;
  try{
    if(kind==='solve') {
      const result=solve(params,step=>{
        if(step.done===step.total||step.done%Math.max(1,Math.floor(step.total/25))===0)
          self.postMessage({id,type:'progress',fraction:step.done/step.total});
      },limits,{compact:true});
      self.postMessage({id,type:'done',result});
    } else if(kind==='sweep') {
      const baseLimits=limits??DEFAULT_LIMITS;
      checkSweepLimits(params,n,baseLimits);
      const sweepLimits={...baseLimits,maxGridCells:Math.min(baseLimits.maxGridCells,
        Math.floor(baseLimits.maxSweepWork/n))};
      const rows=[];
      let unverifiedTails=0;
      for(let m=0;m<n;m++) {
        const value=lo+(hi-lo)*m/(n-1);
        const s=solve({...params,q2:value},undefined,sweepLimits,{compact:true});
        if(s.tailCertifiedAt===null)unverifiedTails++;
        rows.push({q2:value,c:s.levels.map(l=>l.c),counts1:s.levels.map(l=>l.b1.length),counts2:s.levels.map(l=>l.b2.length)});
        self.postMessage({id,type:'progress',fraction:(m+1)/n});
      }
      self.postMessage({id,type:'done',result:{rows,params,lo,hi,n,unverifiedTails}});
    }
  }catch(error){self.postMessage({id,type:'error',message:error.message||String(error)});}
}

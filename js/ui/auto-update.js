/** Resetting debounce: only the last edit in a burst triggers computation. */
export function createDebouncedAction(callback,delayMs) {
  if(!Number.isFinite(delayMs)||delayMs<0)
    throw new Error('computation.autoUpdate.debounceMs must be nonnegative.');
  let timer=null;
  return {
    schedule(){if(timer!==null)clearTimeout(timer);
      timer=setTimeout(()=>{timer=null;callback();},delayMs);},
    cancel(){if(timer!==null)clearTimeout(timer);timer=null;},
    get pending(){return timer!==null;}
  };
}

/** Protect edited parameters from accidental refreshes. No computed grid is stored. */
export const DRAFT_KEY='ratcheting-regions-draft-v1';

export function validatePersistenceConfig(value) {
  if (!value || typeof value.enabled!=='boolean' || !['session','local'].includes(value.storage))
    throw new Error('computation.persistence requires enabled (boolean) and storage ("session" or "local").');
  return value;
}

export function createDraftStorage(settings, environment=globalThis) {
  validatePersistenceConfig(settings);
  if (!settings.enabled) return {save:()=>false,load:()=>null};
  const field=settings.storage==='local'?'localStorage':'sessionStorage';
  return {
    save(draft) {
      try {environment[field].setItem(DRAFT_KEY,JSON.stringify(draft));return true;}
      catch (_) {return false;} // Storage can be unavailable in private browsing.
    },
    load() {
      try {
        const value=environment[field].getItem(DRAFT_KEY);
        const draft=value?JSON.parse(value):null;
        return draft && typeof draft==='object' && !Array.isArray(draft) && draft.version===1 ? draft : null;
      }catch (_) {return null;}
    }
  };
}

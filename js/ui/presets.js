import {$} from './utils.js';
import {expandRegimeParameters} from '../math/parameters.js';

/** The presets in config/defaults.json form an ordered array of named records. */
export function validatePresetList(items, keys) {
  if (!Array.isArray(items)) throw new Error('Expected a presets array in config/defaults.json.');
  const found=new Set();
  return items.map((item,index)=>{
    if (!item || typeof item!=='object' || Array.isArray(item)) throw new Error(`Preset ${index+1} must be an object.`);
    const name=typeof item.name==='string' ? item.name.trim() : '';
    if (!name) throw new Error(`Preset ${index+1} has no name.`);
    if (found.has(name)) throw new Error(`Duplicate preset name: ${name}`);
    found.add(name);
    const preset=expandRegimeParameters(item);
    for (const key of keys) {
      if (typeof preset[key]!=='number' || !Number.isFinite(preset[key])) throw new Error(`Preset "${name}" has no finite ${key}.`);
    }
    return preset;
  });
}

/** One entry for config/defaults.json -> presets; descriptions are optional. */
export function makePreset(name,parameters,description) {
  const trimmed=String(name??'').trim();
  if (!trimmed) throw new Error('Preset name is required.');
  if (trimmed.length>80) throw new Error('Preset names may have at most 80 characters.');
  return description===undefined
    ? {name:trimmed,...expandRegimeParameters(parameters)}
    : {name:trimmed,description:String(description),...expandRegimeParameters(parameters)};
}

export function presetJSON(entry) {return JSON.stringify(entry,null,2);}

export function presetFilename(name) {
  const stem=String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65);
  return `preset-${stem||'parameters'}.json`;
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    try {await navigator.clipboard.writeText(value);return true;} catch (_) { /* Try fallback. */ }
  }
  const area=document.createElement('textarea');
  area.value=value;
  area.setAttribute('readonly','');
  area.style.cssText='position:fixed;left:-9999px;top:0;opacity:0;';
  document.body.appendChild(area);
  area.focus();area.select();
  let success=false;
  try {success=document.execCommand('copy');} catch (_) { /* Clipboard blocked. */ }
  area.remove();
  return success;
}

/** Select a saved preset or export the current parameters. */
export function setupPresets(items,{keys,populate,readParams,saveBlob,notify,autoEnabled=()=>false}) {
  const presets=validatePresetList(items,keys);
  const list=$('presetList');
  $('presetCount').textContent=`${presets.length} saved`;
  const buttons=[];
  function markSelected(index) {
    buttons.forEach((button,i)=>{
      const selected=i===index;
      button.classList.toggle('selected',selected);
      button.setAttribute('aria-pressed',String(selected));
    });
  }
  for (let index=0;index<presets.length;index++) {
    const preset=presets[index];
    const button=document.createElement('button');
    button.type='button';button.className='preset-option';
    button.setAttribute('aria-pressed','false');
    const name=document.createElement('span');name.className='preset-option-name';name.textContent=preset.name;
    button.appendChild(name);
    if (preset.description) {
      const description=document.createElement('span');description.className='preset-option-description';
      description.textContent=preset.description;button.appendChild(description);
    }
    button.addEventListener('click',()=>{
      populate(preset);markSelected(index);
      notify(`Loaded "${preset.name}". ${autoEnabled()?'Auto-update is on.':'Click Compute regions.'}`,'success');
    });
    list.appendChild(button);buttons.push(button);
  }
  function exportEntry() {
    const entry=makePreset('preset-name',readParams(),'preset-description');
    return presetJSON(entry);
  }
  $('copyPreset').addEventListener('click',async()=>{
    try {
      const copied=await copyText(exportEntry());
      notify(copied
        ? 'Preset JSON copied.'
        : 'Clipboard unavailable. Use the download icon instead.',copied?'success':'error');
    }catch(error){notify(error.message,'error');}
  });
  $('downloadPreset').addEventListener('click',()=>{
    try {
      saveBlob(exportEntry()+'\n','application/json','preset-name.json');
      notify('Downloaded preset-name.json.','success');
    }catch(error){notify(error.message,'error');}
  });
  const unselect=()=>markSelected(-1);
  document.querySelectorAll('.fields input').forEach(input=>input.addEventListener('input',unselect));
  return {markUnselected:unselect};
}

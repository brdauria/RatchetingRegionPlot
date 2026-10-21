/** Presets and initial parameters live in config/defaults.json. */
import {expandRegimeParameters} from '../math/parameters.js';
export async function loadConfig() {
  const url = new URL('../../config/defaults.json', import.meta.url);
  const response = await fetch(url, {cache:'no-cache'});
  if (!response.ok) throw new Error(`Could not load config/defaults.json (HTTP ${response.status}). Serve the project over HTTP.`);
  const config = await response.json();
  if (!config?.defaults || !config?.presets) throw new Error('Invalid configuration JSON.');
  return {...config,defaults:expandRegimeParameters(config.defaults)};
}

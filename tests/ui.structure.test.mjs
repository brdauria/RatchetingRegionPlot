import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const base = new URL('../',import.meta.url);
const html = readFileSync(new URL('index.html',base),'utf8');
const js = readFileSync(new URL('js/ui/mathjax-loader.js',base),'utf8');
const mathjax = JSON.parse(readFileSync(new URL('config/mathjax.json',base),'utf8'));
const config = JSON.parse(readFileSync(new URL('config/defaults.json',base),'utf8'));
assert.match(html, /js\/ui\/mathjax-loader\.js/);
assert.match(mathjax.cdn, /^thirdparty\/mathjax\/tex-chtml\.js$/);
assert.match(html, /\\max\\!/);
assert.match(html, /\\mathcal C_i\^k/);
assert.ok(config.defaults.sigma1 === 1 && config.defaults.sigma2 === 1);
for(const id of ['sigma1','sigma2','r1','r2']) {
  assert.equal((html.match(new RegExp(`id="${id}"`,'g'))||[]).length,1);
  assert.equal(typeof config.defaults[id],'number');
}
assert.doesNotMatch(html,/id="(?:sigma|r)"|Common volatility|Both regimes share/);
assert.ok(html.includes('\\sigma_{Z_t}'));
assert.ok(html.includes('\\sigma_i^2'));
assert.ok(html.includes('-(r_i+q_{ij})'));
for (const path of ['css/styles.css','js/math/solver.js','js/math/worker.js','js/ui/app.js']) {
  assert.ok(existsSync(new URL(path,base)),`${path} missing`);
}
assert.match(js,/window\.MathJax/);
assert.doesNotMatch(readFileSync(new URL('js/math/solver.js',base),'utf8'), /MathJax|document\.|window\./);

// One compact preset management area; no experiment JSON controls.
const header = html.match(/<div class="header-actions">([\s\S]*?)<\/div>/)?.[1] ?? '';
const sidebar = html.match(/<aside class="sidebar">([\s\S]*?)<\/aside>/)?.[1] ?? '';
assert.doesNotMatch(header, /loadSettings|saveSettings|Import JSON|Export JSON/);
for (const id of ['copyPreset','downloadPreset']) {
  assert.match(sidebar, new RegExp(`id="${id}"`));
  assert.equal((html.match(new RegExp(`id="${id}"`,'g')) || []).length, 1);
}
assert.doesNotMatch(sidebar,/presetName|saveSettings|loadSettings|Import JSON|Full experiment/);
assert.match(sidebar,/class="preset-tools"/);
assert.match(sidebar,/class="preset-list"/);
assert.ok(existsSync(new URL('js/ui/persistence.js',base)));

console.log('PASS: modular assets, MathJax, compact presets, no duplicate JSON area');

// Root publication and current model copy.
assert.ok(!existsSync(new URL('docs/', base)));
assert.ok(existsSync(new URL('.nojekyll', base)));
assert.doesNotMatch(html, /time normalization|independent of MathJax|RESEARCH LAB/);
assert.match(html, /Pin current solution/);
assert.match(html, /Show pinned boundaries/);
assert.match(html, /data-tab="curvature"/);
assert.match(html, /id="tab-curvature"/);
assert.match(html, /id="curvatureSlider"/);
assert.match(html, /id="curvatureFromX"/);
assert.match(html, /id="curvatureToX"/);
for (const button of html.matchAll(/<button\b[^>]*>/g)) {
  assert.match(button[0], /type="button"/);
}
console.log('PASS: root publication and updated interface text');

// Independent view controls live below the relevant canvas, not in the header.
assert.doesNotMatch(html,/id="viewX"/);
for(const [canvas,id] of [['map1','viewXone'],['map2','viewXtwo'],['mapOverlay','viewXcombined'],['slice1','sliceViewXone'],['slice2','sliceViewXtwo'],['sliceOverlay','sliceViewXcombined']]){
  assert.match(html,new RegExp(`<canvas id="${canvas}"[^>]*></canvas>\\s*<div class="region-viewport"[^>]*>\\s*<label[^>]*>[^<]*<input id="${id}"`));
}

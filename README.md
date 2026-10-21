# Ratcheting Region Plotter

Continuation and action regions for a two-regime Brownian dividend-ratcheting model, with separate volatility and discount rates in each regime.

## Open the single-file version

Open `ratcheting-general.html` directly in a modern browser. It embeds the solver, interface, styles, defaults and presets. Only equation typesetting needs an internet connection. If background workers are unavailable, calculation falls back to the main thread.

To regenerate that HTML after editing the source, run `npm run build:standalone`. No package installation is required. The modular version below remains suitable for hosting.

## Run locally

From the repository root:

```sh
python -m http.server 8000
```

Open <http://localhost:8000/>. No build step is required. Use a web server rather than opening `index.html` as a local file.

## Publish on GitHub Pages

Place the contents of this project at the repository root. In **Settings > Pages**, choose **Deploy from a branch**, select your branch, and set the folder to **/(root)**.

When replacing the earlier layout, remove the old `docs/` directory and change the Pages source from `/docs` to `/(root)`. Keep any existing repository licence or custom-domain configuration.

## Files

```text
index.html
css/styles.css
js/math/          Solver, worker and grid limits
js/ui/            Interface, charts, presets and saved settings
config/
  defaults.json   Parameters, presets and computation settings
  mathjax.json    MathJax settings and CDN address
tests/
package.json
.nojekyll
```

## Using the plots

Select a preset or edit the parameters, then choose **Compute regions**. The inputs are volatilities `sigma1`, `sigma2`, discount rates `r1`, `r2`, drifts `mu1`, `mu2`, transition rates `q1` = q12 and `q2` = q21, dividend interval `cmin` to `cmax`, grid steps `dc`, `dx`, and surplus cutoff `xmax`.

Enable **Overlap Regime 1 and Regime 2** above the plots to use one shared chart in both **Regions** and **Rate slice**. Regime 1 is drawn underneath, and Regime 2 is drawn on top with 40% transparency (60% opacity). The combined region legend identifies both continuing, only Regime 1 continuing, only Regime 2 continuing, and both acting. Rate-slice curves share the same axes; Regime 1 is blue and solid, and Regime 2 is orange and dashed. Uncheck the box to restore the separate plots. The setting is saved with your other view settings, and toggling it does not recompute the solution. PNG export follows the selected region view and includes the combined legend when overlapping.

**Regions** shows blue continuation and orange action. **Rate slice** shows the normalized gap between consecutive dividend levels. **Parameter sweep** varies q21 and counts continuation bands at each dividend level. **Pin current solution** retains boundaries for comparison with subsequent calculations; **Show pinned boundaries** toggles the overlay. CSV and PNG exports are beneath the plots.

The copy and download icons beside **Presets** export the current inputs with `preset-name` and `preset-description` placeholders. Edit those fields and add the object to the `presets` array in `config/defaults.json`.

## Configuration

All parameter defaults and presets are in `config/defaults.json`. The computation settings are:

```json
"computation": {
  "autoUpdate": { "enabled": false, "debounceMs": 500 },
  "persistence": { "enabled": true, "storage": "session" },
  "limits": {
    "maxSpatialSteps": 1800,
    "maxRateSteps": 300,
    "maxGridCells": 250000,
    "maxSweepWork": 1800000,
    "maxSweepSamples": 31
  }
}
```

When **Auto-update plots** is enabled, every parameter edit restarts the delay. Unchanged numerical inputs reuse the last calculation.

Inputs are saved after each edit and restored on reload. `session` storage lasts for the current tab; `local` storage preserves settings across browser sessions. Set `persistence.enabled` to `false` to disable saving. Previously saved settings take precedence over defaults. Computed grids are not saved.

Grid sizes are `nX = max(3, round(xmax/dx))` and `nC = max(1, round((cmax-cmin)/dc))`. The effective steps are adjusted to include the endpoints. Limits apply to `nX`, `nC`, `nX*nC`, and, for sweeps, `samples*nX*nC`. Raise the corresponding limits for finer grids, allowing for increased memory use and computation time.

MathJax loads from the CDN specified in `config/mathjax.json`; equation rendering requires access to that address.

## Numerical method

The fixed-rate value at `cmax` uses the two negative characteristic roots of
`a1(lambda)*a2(lambda) - q1*q2 = 0`, where
`ai(lambda) = sigma_i^2*lambda^2/2 + (mu_i-cmax)*lambda - (r_i+q_i)`.
The two limiting values are `cmax*(R-Q)^(-1)*[1,1]`, where `R = diag(r1,r2)`; they generally differ. Each regime uses its own volatility in the spatial stencil and its own discount in the HJB equation. Lower dividend levels are solved in descending order, using the preceding level as the obstacle. Each level uses an exponentially fitted spatial discretization and block-tridiagonal policy iteration.

At zero surplus the value is zero. At `xmax` it is set to the value of paying `cmax` permanently. Check narrow bands by reducing both grid steps and increasing `xmax`. The reported residual measures discrete complementarity error, not mesh or truncation error.

Band counts include runs of at least two surplus grid points. CSV endpoints are the first and last included grid points, not interpolated free boundaries. The full-grid CSV also includes masks and normalized gaps.

## Tests

With Node.js installed:

```sh
npm test
```

No package installation is needed. Tests cover the original two-band example, equal-coefficient regression, unequal-coefficient fixed-rate equations and limits, regime relabeling, independent boundary-value comparison, grid limits, presets, input recovery, workers, and the auto-update delay.

## Credits

Interface adapted from [VQTPlot](https://github.com/brdauria/VQTPlot). Equations typeset with [MathJax](https://www.mathjax.org/).

## General-coefficient update

Use the four independent inputs `sigma1`, `sigma2`, `r1`, `r2`. They and both transition rates must be strictly positive. The original presets retain their original equal coefficients; the preset **Unequal volatility and discount** demonstrates different values in the two regimes.

Legacy parameter objects, JSON presets, URL parameters and saved drafts with common `sigma` and `r` are expanded into equal regime coefficients. Explicit regime values take precedence. New exports use the four regime-specific names. Solver results expose the canonical coefficients in `params`, and `terminalLimit` (and `fixedRate(...).limit`) is now an array `[limit1, limit2]`.

Replace the full application folder, or replace `index.html`, `config/defaults.json`, `js/math/solver.js`, `js/ui/app.js`, `js/ui/config.js`, `js/ui/presets.js` and add `js/math/parameters.js`. Styles, charts, exports, and the worker interface require no changes.

## Verification for this update

The Node test suite passes, including the original counterexample and four independently computed fixed-rate reference cases. The unequal-coefficient reference values were obtained with an adaptive boundary-value ODE solver and agree to within 1e-7. Startup, independent field edits, validation, old saved settings and sweeps were also checked using a simulated DOM for both the modular and single-file versions. A real browser preview was blocked by the execution environment; visual appearance and browser-specific behavior were not verified here.

## Overlay update

To add the overlap feature to the previous general-coefficient version, replace `index.html`, `css/styles.css`, `js/ui/app.js`, `js/ui/charts.js`, and `js/ui/exports.js`, or use the complete updated folder. The numerical solver is unchanged. The single-file version includes all of these updates.

The overlap was checked with real canvas rendering at standard and double pixel density: all four region combinations produce the correct distinct composite colors, and alpha is restored after drawing. Combined maps, shared-scale slice curves, the checkbox, persistence, and both PNG export modes were checked.

# Ratcheting Region Plotter

Continuation and action regions for a two-regime Brownian dividend-ratcheting model, with common volatility and discount rate.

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

Select a preset or edit the parameters, then choose **Compute regions**. The inputs are the common volatility `sigma`, common discount rate `r`, drifts `mu1`, `mu2`, transition rates `q1` = q12 and `q2` = q21, dividend interval `cmin` to `cmax`, grid steps `dc`, `dx`, and surplus cutoff `xmax`.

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

The fixed-rate value at `cmax` uses the two negative characteristic roots. Lower dividend levels are solved in descending order, using the preceding level as the obstacle. Each level uses an exponentially fitted spatial discretization and block-tridiagonal policy iteration.

At zero surplus the value is zero. At `xmax` it is set to the value of paying `cmax` permanently. Check narrow bands by reducing both grid steps and increasing `xmax`. The reported residual measures discrete complementarity error, not mesh or truncation error.

Band counts include runs of at least two surplus grid points. CSV endpoints are the first and last included grid points, not interpolated free boundaries. The full-grid CSV also includes masks and normalized gaps.

## Tests

With Node.js installed:

```sh
npm test
```

No package installation is needed. The tests cover the two-band example, equal drifts, volatility rescaling, grid limits, presets, input recovery, and the auto-update delay.

## Credits

Interface adapted from [VQTPlot](https://github.com/brdauria/VQTPlot). Equations typeset with [MathJax](https://www.mathjax.org/).

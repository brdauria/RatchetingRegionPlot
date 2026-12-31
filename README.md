# Ratcheting Region Plotter

Continuation and action regions for a two-regime Brownian dividend-ratcheting model, with separate volatility and discount rates in each regime.

## Run locally

Unzip the app and run this command from the `webapp.local` folder:

```sh
python3 -m http.server 8000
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
  mathjax.json    MathJax settings and script path
tests/
package.json
.nojekyll
```

## Using the plots

Select a preset or edit the parameters, then choose **Compute regions**. The inputs are volatilities `sigma1`, `sigma2`, discount rates `r1`, `r2`, drifts `mu1`, `mu2`, transition rates `q1` = q12 and `q2` = q21, dividend interval `cmin` to `cmax`, grid steps `dc`, `dx`, and displayed surplus range `xmax`. The solver can use a longer or shorter internal grid.

Enable **Overlap Regime 1 and Regime 2** above the plots to use one shared chart in both **Regions** and **Rate slice**. Regime 1 is drawn underneath, and Regime 2 is drawn on top with 40% transparency (60% opacity). The combined region legend identifies both continuing, only Regime 1 continuing, only Regime 2 continuing, and both acting. Rate-slice curves share the same axes; Regime 1 is blue and solid, and Regime 2 is orange and dashed. Uncheck the box to restore the separate plots. The setting is saved with your other view settings, and toggling it does not recompute the solution. PNG and PDF export follow the selected region view and includes the combined legend when overlapping.

**Regions** shows blue continuation and orange action. **Rate slice** shows `(V(x,c) − V(x,c+Δc))/Δc`, a finite-difference proxy for the negative **rate** derivative. **Second derivative** shows signed curvature in the **surplus** variable. It uses centered differences of the stored corrections to the analytic maximum-rate value and leaves a gap wherever a stencil would cross a change of branch. Use **From x** and **To x** to inspect a small surplus range. The boundary table shows the nearest usable samples on either side. Refine both grid steps to check whether a possible jump persists. Select the maximum rate for the exact analytic curvature. Under the plots, choose both regimes or one regime and export a self-contained black-and-white PGFPlots figure (.tex) or a whitespace-delimited numerical table (.dat). Both use the selected rate and visible surplus range. Missing curvature stencils are exported as `nan` (not interpolated); the data header records parameters and boundary samples, while TikZ distinguishes current and inherited boundaries by dashed and dotted lines and marks the nearest usable samples with open circles. In LaTeX load `pgfplots` with `compat=1.18` and use `\input{ratcheting-curvature.tex}` (or `ratcheting-curvature-regime1.tex` / `ratcheting-curvature-regime2.tex`).

Under each **Regions** plot, enter a positive **View x ≤** limit, choose **Auto** to fit the continuation region (with a margin), or choose **Full domain** to fill the limit with the current stored surplus extent. The limits are independent, and values beyond the stored extent are clipped with a notice. The combined view has its own limit; when automatic it uses the larger of the two separate ranges. The same controls are mirrored in **Rate slice**. Changing ranges only redraws the plots, including contours, pinned boundaries and PNG/PDF export; no numerical solve is triggered. Settings are saved in the draft; the obsolete shared range is not restored when upgrading.

In **Regions**, enable **Show value contours** to overlay labelled isolines of the actual value function (not the normalized gap). Each regime has its own levels, computed over the currently visible surplus interval and full rate range. **Spacing** selects linear (additive ΔV) or logarithmic (multiplicative ratio) spacing. **Levels per regime** sets the requested number (1–40). Leave the separate R1/R2 **first level** and **Step ΔV / Level ratio** fields blank for automatic spacing: linear starts at Vmax/(count+1), logarithmic starts at 1% of that regime's visible maximum Vmax. Automatic spacing distributes the requested levels below Vmax and adapts when the viewport changes. Explicit first levels must be positive, explicit linear steps positive, and explicit ratios greater than one; manual settings may yield fewer levels. The list below the controls reports each regime's actual levels and spacing. Regime 1 uses dark teal solid lines and Regime 2 magenta lines (dashed in overlapping mode), each with a light outline. Labels are omitted where they would overlap. The overlay appears in PNG and PDF exports and settings persist with the other view settings.

The contours reconstruct the discrete value at each grid point as `V_i^k = V_i^N + dc * sum_{l=k}^{N-1} gap_i^l`, including the analytic maximum-rate row. Marching squares interpolates the reconstructed values at the actual surplus and rate coordinates. No new obstacle solve is needed. The curves are numerical isolines, not exact continuous-rate free boundaries; the existing unverified-tail warning and discretization limitations apply.

**Parameter sweep** varies q21 and counts continuation bands at each dividend level. **Pin current solution** retains boundaries for comparison with subsequent calculations. CSV and PNG/PDF exports are beneath the plots.

**Publication exports:** PNG and PDF use a fixed, white-background figure with Times-style serif typography, italic variables, black axes, muted blue continuation and pale-orange action fills, panel labels and a shared legend. They follow the current separate or combined view, viewport limits, contours and pinned boundaries, without recomputation. The PNG is rasterized at 300 pixels per inch of the PDF figure size; PDF is vector with standard Times fonts. The on-screen plotting style is unchanged.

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

MathJax is served from the local copy in `thirdparty/`, as set in `config/mathjax.json`; no external server is contacted.

## Numerical method

The fixed-rate value at `cmax` uses the two negative characteristic roots of
`a1(lambda)*a2(lambda) - q1*q2 = 0`, where
`ai(lambda) = sigma_i^2*lambda^2/2 + (mu_i-cmax)*lambda - (r_i+q_i)`.
The two limiting values are `cmax*(R-Q)^(-1)*[1,1]`, where `R = diag(r1,r2)`; they generally differ. Each regime uses its own volatility in the spatial stencil and its own discount in the HJB equation. Lower dividend levels are solved in descending order, using the preceding level as the obstacle. Each level uses an exponentially fitted spatial discretization and block-tridiagonal policy iteration.

At zero surplus the value is zero. The solver tries the analytic maximum-rate value at a trial right boundary and checks the discrete obstacle condition at the first omitted node in both regimes. Farther right, an analytic upper bound on the slope of the maximum-rate value ensures that immediate switching satisfies the discrete equations. The solver extends its internal grid if the check fails. If the grid budget is reached first, a warning marks the right tail as unverified. The check concerns the discrete problem. Mesh error is assessed by refining the grid.

The backward recursion keeps a single working value slice. A slice that can be shown to act everywhere inherits its obstacle without a linear solve. For plotting and export, the browser keeps runs of nonzero gaps instead of retaining a dense grid of values and classifications.

Band counts include runs of at least two surplus grid points. CSV endpoints are the first and last included grid points, not interpolated free boundaries. The full-grid CSV also includes masks and normalized gaps.

## Tests

With Node.js installed:

```sh
npm test
```

No package installation is needed. Tests cover the original two-band example, the fixed-rate equations and limits, regime relabeling, the verified right tail, agreement across display ranges, compact gaps, analytic curvature, presets, saved inputs, workers, and the auto-update delay.

## Credits

Interface adapted from [VQTPlot](https://github.com/brdauria/VQTPlot). Equations typeset with [MathJax](https://www.mathjax.org/).

## Compatibility

Use the four independent inputs `sigma1`, `sigma2`, `r1`, `r2`. They and both transition rates must be strictly positive. The original presets retain their original equal coefficients; the preset **Unequal volatility and discount** demonstrates different values in the two regimes.

Legacy parameter objects, JSON presets, URL parameters and saved drafts with common `sigma` and `r` are expanded into equal regime coefficients. Explicit regime values take precedence. New exports use the four regime-specific names. Solver results expose the canonical coefficients in `params`, and `terminalLimit` (and `fixedRate(...).limit`) is now an array `[limit1, limit2]`.


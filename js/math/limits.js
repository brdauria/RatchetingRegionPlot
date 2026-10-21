/** Computation budgets shared by the interface and the numerical solver.
 *  Configuration overrides live in config/defaults.json -> computation.limits.
 */
export const DEFAULT_LIMITS=Object.freeze({
  maxSpatialSteps:1800,
  maxRateSteps:300,
  maxGridCells:250000,
  maxSweepWork:1800000,
  maxSweepSamples:31
});

export function validateLimits(limits=DEFAULT_LIMITS) {
  for(const name of Object.keys(DEFAULT_LIMITS)) {
    const value=limits[name];
    if(!Number.isSafeInteger(value)||value<1)
      throw new Error(`Invalid computation.limits.${name}: expected a positive integer.`);
  }
  if(limits.maxSweepSamples<3)throw new Error('computation.limits.maxSweepSamples must be at least 3.');
  return limits;
}

export function gridShape(p) {
  if(!(p.dx>0 && p.dc>0 && p.xmax>0 && p.cmax>p.cmin))
    throw new Error('Positive grid steps, xₘₐₓ, and a nonempty rate interval are required.');
  return {nX:Math.max(3,Math.round(p.xmax/p.dx)),
    nC:Math.max(1,Math.round((p.cmax-p.cmin)/p.dc))};
}

export function checkGridLimits(p,limits=DEFAULT_LIMITS) {
  validateLimits(limits);
  const {nX,nC}=gridShape(p);
  if(nX>limits.maxSpatialSteps||nC>limits.maxRateSteps||nX*nC>limits.maxGridCells)
    throw new Error(`Grid ${nX} × ${nC} exceeds the configured browser limits `+
      `(${limits.maxSpatialSteps} surplus steps, ${limits.maxRateSteps} rate steps, `+
      `${limits.maxGridCells} cells). Increase Δx or Δc, or edit `+
      '`computation.limits` in `config/defaults.json`.');
  return {nX,nC};
}

export function checkSweepLimits(p,samples,limits=DEFAULT_LIMITS) {
  const {nX,nC}=checkGridLimits(p,limits);
  if(!Number.isInteger(samples)||samples<3||samples>limits.maxSweepSamples)
    throw new Error(`Choose between 3 and ${limits.maxSweepSamples} sweep samples.`);
  if(samples*nX*nC>limits.maxSweepWork)
    throw new Error(`Sweep exceeds ${limits.maxSweepWork} configured cell-solves. `+
      'Coarsen the grid, reduce sweep samples, or edit `computation.limits.maxSweepWork`.');
}

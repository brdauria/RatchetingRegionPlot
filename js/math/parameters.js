/** Expand legacy common coefficients in presets, URLs, drafts and direct calls.
 * Explicit regime coefficients take precedence; invalid edits stay invalid.
 */
export function expandRegimeParameters(p) {
  const {sigma,r,...rest}=p;
  return {...rest,
    sigma1:p.sigma1===undefined?sigma:p.sigma1,
    sigma2:p.sigma2===undefined?sigma:p.sigma2,
    r1:p.r1===undefined?r:p.r1,
    r2:p.r2===undefined?r:p.r2};
}

export function validateModelParameters(parameters) {
  const p=expandRegimeParameters(parameters);
  for(const key of ['sigma1','sigma2','r1','r2','q1','q2']) {
    if(!Number.isFinite(p[key]) || p[key]<=0)
      throw new Error(`Require finite ${key} > 0.`);
  }
  for(const key of ['mu1','mu2','cmax']) {
    if(!Number.isFinite(p[key]))throw new Error(`Require finite ${key}.`);
  }
  if(p.cmax<0)throw new Error('Require cmax ≥ 0.');
  return p;
}

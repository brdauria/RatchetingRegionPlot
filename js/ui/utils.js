export const $ = id => document.getElementById(id);
export function format(x, dec=3) {return Number(x).toFixed(dec).replace(/0+$/, '').replace(/\.$/, '');}

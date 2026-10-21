/* Load MathJax from config/mathjax.json. */
(async () => {
  try {
    const url = new URL('../../config/mathjax.json', document.currentScript.src);
    const response = await fetch(url);
    if (!response.ok) throw Error(`MathJax configuration: HTTP ${response.status}`);
    const {cdn, settings} = await response.json();
    if (!cdn || !settings) throw Error('Invalid MathJax configuration.');
    window.MathJax = settings;
    const script = document.createElement('script');
    script.src = cdn;
    script.async = true;
    script.onerror = () => console.warn('Could not load MathJax from the configured CDN.');
    document.head.appendChild(script);
  } catch (error) {
    console.warn('MathJax configuration could not be loaded:', error);
  }
})();

// Picks the colors before the page is drawn, so that the wrong ones never flash. Loaded in the <head> of every page, not as a module.
// The colors themselves are in site.css. The choice is made in the settings sheet, which site.js builds.
(function () {
  const root = document.documentElement;
  let saved = null;
  try { saved = (JSON.parse(localStorage.getItem('mhn-helper:settings') || 'null') || {}).theme; } catch (e) { /* follow the device */ }
  root.dataset.theme = saved === 'snow' || saved === 'volcano' ? saved
    : matchMedia('(prefers-color-scheme: light)').matches ? 'snow' : 'volcano';
})();

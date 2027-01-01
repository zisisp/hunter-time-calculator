(function () {
  const root = document.documentElement;
  let saved = null;
  try { saved = (JSON.parse(localStorage.getItem('mhn-helper:settings') || 'null') || {}).theme; } catch (e) {}
  root.dataset.theme = saved === 'volcano' ? 'volcano' : 'snow';
})();

// Тема ставится до первой отрисовки, чтобы экран не мигал.
try {
  var p = JSON.parse(localStorage.getItem('tripuxa.prefs') || '{}')
  if (p.theme && p.theme !== 'auto') document.documentElement.dataset.theme = p.theme
} catch (e) {}

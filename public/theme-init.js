/* Apply the saved appearance before first paint. Kept separate from index.html
   so the production CSP can forbid inline scripts. */
(() => {
  try {
    const theme = localStorage.getItem('fuel.theme');
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    const light =
      theme === 'light' ||
      (theme !== 'dark' && window.matchMedia('(prefers-color-scheme: light)').matches);
    const themeColor = document.getElementById('theme-color');
    if (themeColor) themeColor.setAttribute('content', light ? '#f6f7f3' : '#08090a');
  } catch {
    /* storage blocked: fall back to the OS preference */
  }
})();

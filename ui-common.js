(function () {
  const THEME_KEY = 'fbla-theme';
  const current = localStorage.getItem(THEME_KEY) || 'light';
  document.body.dataset.theme = current;

  const themeToggle = document.getElementById('themeToggle');
  if (themeToggle) {
    const renderLabel = () => {
      themeToggle.textContent = document.body.dataset.theme === 'light' ? 'Dark Mode' : 'Light Mode';
    };
    renderLabel();
    themeToggle.onclick = () => {
      document.body.dataset.theme = document.body.dataset.theme === 'light' ? 'dark' : 'light';
      localStorage.setItem(THEME_KEY, document.body.dataset.theme);
      renderLabel();
    };
  }
})();

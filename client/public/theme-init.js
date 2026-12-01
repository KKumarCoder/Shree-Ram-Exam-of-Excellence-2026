// Apply before the app paints to avoid a bright flash on dark-theme visits.
(() => {
  let saved;
  try {
    saved = localStorage.getItem('shree-theme') || localStorage.getItem('shree_admin_theme');
  } catch {}
  const mode = ['light', 'dark', 'system'].includes(saved) ? saved : 'system';
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved = mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;

  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeMode = mode;
  document.documentElement.style.colorScheme = resolved;
  if (resolved === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
})();

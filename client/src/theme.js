import { useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'shree-theme';
const LEGACY_ADMIN_KEY = 'shree_admin_theme';
const THEME_EVENT = 'shree-theme-change';

export function getSavedThemeMode() {
  try {
    const val = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_ADMIN_KEY);
    if (['light', 'dark', 'system'].includes(val)) return val;
  } catch {}
  return 'system';
}

export function resolveTheme(mode) {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyThemeMode(mode) {
  const safeMode = ['light', 'dark', 'system'].includes(mode) ? mode : 'system';
  const resolved = resolveTheme(safeMode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.themeMode = safeMode;
    root.style.colorScheme = resolved;
    root.classList.toggle('dark', resolved === 'dark');
  }
  try {
    localStorage.setItem(STORAGE_KEY, safeMode);
    localStorage.setItem(LEGACY_ADMIN_KEY, safeMode);
  } catch {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { mode: safeMode, resolved } }));
  }
  return { mode: safeMode, resolved };
}

export function useThemeMode() {
  const [mode, setMode] = useState(() => getSavedThemeMode());
  const [resolved, setResolved] = useState(() => resolveTheme(getSavedThemeMode()));

  useEffect(() => {
    const syncState = () => {
      const currentMode = getSavedThemeMode();
      const currentResolved = resolveTheme(currentMode);
      setMode(currentMode);
      setResolved(currentResolved);
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = currentResolved;
        document.documentElement.dataset.themeMode = currentMode;
        document.documentElement.style.colorScheme = currentResolved;
        document.documentElement.classList.toggle('dark', currentResolved === 'dark');
      }
    };

    syncState();

    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const onSystemChange = () => {
      if (getSavedThemeMode() === 'system') syncState();
    };
    const onCustomEvent = (e) => {
      if (e.detail) {
        setMode(e.detail.mode);
        setResolved(e.detail.resolved);
      } else {
        syncState();
      }
    };
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY || e.key === LEGACY_ADMIN_KEY || e.key === null) {
        syncState();
      }
    };

    mq?.addEventListener('change', onSystemChange);
    window.addEventListener(THEME_EVENT, onCustomEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      mq?.removeEventListener('change', onSystemChange);
      window.removeEventListener(THEME_EVENT, onCustomEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setThemeMode = useCallback((nextMode) => {
    const res = applyThemeMode(nextMode);
    setMode(res.mode);
    setResolved(res.resolved);
  }, []);

  const cycleThemeMode = useCallback(() => {
    const order = ['light', 'dark', 'system'];
    const currentIdx = order.indexOf(mode);
    const nextMode = order[(currentIdx + 1) % order.length];
    setThemeMode(nextMode);
  }, [mode, setThemeMode]);

  return { mode, resolved, isDark: resolved === 'dark', setThemeMode, cycleThemeMode };
}

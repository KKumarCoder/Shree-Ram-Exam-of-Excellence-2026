import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useThemeMode } from './theme.js';

export function ThemeToggle() {
  const { mode, resolved, cycleThemeMode } = useThemeMode();

  const Icon = mode === 'system' ? Monitor : resolved === 'dark' ? Moon : Sun;
  const label = mode === 'system' ? 'System' : mode === 'dark' ? 'Dark' : 'Light';
  const nextLabel = mode === 'light' ? 'dark' : mode === 'dark' ? 'system' : 'light';

  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={cycleThemeMode}
      aria-label={`Current theme: ${label}. Switch to ${nextLabel} theme`}
      aria-pressed={resolved === 'dark'}
      title={`Theme: ${label} (click to switch to ${nextLabel})`}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

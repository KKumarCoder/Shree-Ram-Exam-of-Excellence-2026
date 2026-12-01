import React, { useEffect } from 'react';
import { Monitor, Moon, Sun, SlidersHorizontal, X, Loader2 } from 'lucide-react';
import { useThemeMode } from '../theme.js';

export function ThemeSegmentedControl({ compact = false }) {
  const { mode, setThemeMode } = useThemeMode();
  const options = [
    { id: 'light', label: 'Light', Icon: Sun },
    { id: 'dark', label: 'Dark', Icon: Moon },
    { id: 'system', label: 'System', Icon: Monitor },
  ];

  return (
    <div className="theme-segmented" role="group" aria-label="Theme preference">
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={mode === id ? 'active' : ''}
          onClick={() => setThemeMode(id)}
          aria-pressed={mode === id}
          title={`${label} theme`}
        >
          <Icon size={14} aria-hidden="true" />
          {!compact && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}

export function ResponsiveFilterSheet({
  open,
  onOpen,
  onClose,
  onReset,
  activeCount = 0,
  title = 'Filter Records',
  children,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      <button
        type="button"
        className="resp-filter-trigger"
        onClick={onOpen}
        aria-expanded={open}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
        <span>Filters</span>
        {activeCount > 0 && <span className="resp-filter-count">{activeCount}</span>}
      </button>

      {open && (
        <div
          className="resp-sheet-backdrop"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <div className="resp-sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div className="resp-sheet-head">
              <h3>{title}</h3>
              <button
                type="button"
                className="resp-sheet-close"
                onClick={onClose}
                aria-label="Close filters"
              >
                <X size={18} />
              </button>
            </div>
            <div className="resp-sheet-body">{children}</div>
            <div className="resp-sheet-footer">
              {onReset && (
                <button type="button" className="erp-btn-soft" onClick={onReset}>
                  Reset All
                </button>
              )}
              <button type="button" className="erp-btn-cta" onClick={onClose}>
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function ResponsiveLoadingState({ label = 'Loading records…' }) {
  return (
    <div className="resp-state-box" role="status" aria-live="polite">
      <Loader2 size={24} className="admin-spin" />
      <span>{label}</span>
    </div>
  );
}

export function ResponsiveEmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="resp-state-box">
      {Icon && <Icon size={28} aria-hidden="true" />}
      {title && <strong style={{ color: 'var(--erp-navy, var(--text))' }}>{title}</strong>}
      {description && <p style={{ margin: 0, fontSize: '0.86rem' }}>{description}</p>}
      {action}
    </div>
  );
}

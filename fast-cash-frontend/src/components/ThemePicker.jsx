import React, { useState, useEffect, useRef, useCallback } from 'react';
import { THEME_OPTIONS, getThemeMeta } from '../themes';

export default function ThemePicker({
  themeKey = 'classic',
  onChangeTheme,
  themeSyncState = null,
}) {
  const [open, setOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [focusedIndex, setFocusedIndex] = useState(() =>
    Math.max(0, THEME_OPTIONS.findIndex((t) => t.key === themeKey))
  );
  const [showSavedBadge, setShowSavedBadge] = useState(false);

  const containerRef = useRef(null);
  const cardRefs = useRef([]);
  const activeMeta = getThemeMeta(themeKey);

  // Fade in "Saved" badge for 2s after saving, then fade out
  useEffect(() => {
    if (themeSyncState?.saved && !themeSyncState?.saving) {
      setShowSavedBadge(true);
      const timer = setTimeout(() => {
        setShowSavedBadge(false);
      }, 2000);
      return () => clearTimeout(timer);
    }
    if (themeSyncState?.saving) {
      setShowSavedBadge(false);
    }
    return undefined;
  }, [themeSyncState?.saved, themeSyncState?.saving]);

  // Apply temporary live preview on hover while popover is open; revert on close
  useEffect(() => {
    const applyDomTheme = (key) => {
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', key);
        const shell = document.querySelector('.app-shell');
        if (shell) shell.setAttribute('data-theme', key);
      }
    };
    if (open && hoveredKey) {
      applyDomTheme(hoveredKey);
    } else {
      applyDomTheme(themeKey);
    }
  }, [open, hoveredKey, themeKey]);

  const closeAndRevert = useCallback(() => {
    setHoveredKey(null);
    setOpen(false);
  }, []);

  // Outside click & Escape handler
  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeAndRevert();
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAndRevert();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, closeAndRevert]);

  useEffect(() => {
    if (open) {
      const idx = Math.max(0, THEME_OPTIONS.findIndex((t) => t.key === themeKey));
      setFocusedIndex(idx);
      setTimeout(() => {
        cardRefs.current[idx]?.focus();
      }, 20);
    }
  }, [open, themeKey]);

  const handleSelectTheme = (key) => {
    setHoveredKey(null);
    setOpen(false);
    if (onChangeTheme) {
      onChangeTheme(key);
    }
  };

  const handleGridKeyDown = (e, idx) => {
    const total = THEME_OPTIONS.length;
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % total;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + total) % total;
    else if (e.key === 'ArrowDown') nextIdx = (idx + 2) % total;
    else if (e.key === 'ArrowUp') nextIdx = (idx - 2 + total) % total;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSelectTheme(THEME_OPTIONS[idx].key);
      return;
    } else {
      return;
    }
    e.preventDefault();
    setFocusedIndex(nextIdx);
    setHoveredKey(THEME_OPTIONS[nextIdx].key);
    cardRefs.current[nextIdx]?.focus();
  };

  const swatches = activeMeta.swatches || ['#1E3A5F', '#4F46E5', '#C9A227'];

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-2">
      <button
        type="button"
        aria-label="Select Web Theme"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? closeAndRevert() : setOpen(true))}
        title={`Theme: ${activeMeta.name}`}
        className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2"
        style={{
          backgroundColor: 'var(--surface-2)',
          borderColor: 'var(--border)',
          color: 'var(--text)',
          '--tw-ring-color': 'var(--primary)',
        }}
      >
        {/* 3-colour swatch pill */}
        <span className="inline-flex items-center -space-x-1 shrink-0" aria-hidden="true">
          {swatches.map((clr, idx) => (
            <span
              key={`trig-sw-${idx}`}
              className="w-3.5 h-3.5 rounded-full border border-white/40 shadow-2xs"
              style={{ backgroundColor: clr }}
            />
          ))}
        </span>
        <span className="hidden sm:inline truncate max-w-[130px]">{activeMeta.name}</span>
        <svg
          className={`w-3.5 h-3.5 transition-transform duration-200 shrink-0 ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
          style={{ color: 'var(--text-muted)' }}
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Syncing / Saved / Error badges */}
      {themeSyncState?.saving && (
        <span
          className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
          style={{
            backgroundColor: 'var(--warning-soft)',
            color: 'var(--warning)',
            borderColor: 'var(--border)',
          }}
        >
          Saving...
        </span>
      )}
      <span
        aria-live="polite"
        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-opacity duration-300 ${
          showSavedBadge && !themeSyncState?.saving ? 'opacity-100' : 'opacity-0 pointer-events-none hidden sm:inline-block'
        }`}
        style={{
          backgroundColor: 'var(--success-soft)',
          color: 'var(--success)',
          borderColor: 'var(--border)',
        }}
      >
        Saved
      </span>
      {themeSyncState?.error && (
        <span
          className="text-[10px] font-bold px-2 py-0.5 rounded-full border max-w-[180px] truncate"
          style={{
            backgroundColor: 'var(--danger-soft)',
            color: 'var(--danger)',
            borderColor: 'var(--border)',
          }}
          title={themeSyncState.error}
        >
          {themeSyncState.error}
        </span>
      )}

      {/* 2-Column Popover */}
      {open && (
        <div
          role="dialog"
          aria-label="Theme Picker"
          onMouseLeave={() => setHoveredKey(null)}
          className="absolute right-0 top-full mt-2 w-[310px] sm:w-[370px] max-w-[92vw] rounded-2xl border p-3 shadow-2xl z-50"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--text)',
            boxShadow: '0 20px 44px -10px rgba(0, 0, 0, 0.32), 0 0 0 1px var(--border)',
          }}
        >
          <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b" style={{ borderColor: 'var(--border)' }}>
            <div>
              <span className="text-xs font-extrabold tracking-tight block" style={{ color: 'var(--text)' }}>
                Choose Theme
              </span>
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Hover to preview live &bull; Click to save
              </span>
            </div>
            <button
              type="button"
              onClick={closeAndRevert}
              aria-label="Close Theme Picker"
              className="w-6 h-6 rounded-lg flex items-center justify-center text-sm font-bold cursor-pointer hover:opacity-80"
              style={{ color: 'var(--text-muted)' }}
            >
              ×
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {THEME_OPTIONS.map((t, idx) => {
              const isActive = t.key === themeKey;
              const isPreviewed = t.key === hoveredKey;
              const dots = t.swatches || ['#1E3A5F', '#4F46E5', '#C9A227'];
              return (
                <button
                  key={t.key}
                  ref={(el) => { cardRefs.current[idx] = el; }}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  tabIndex={focusedIndex === idx ? 0 : -1}
                  onMouseEnter={() => setHoveredKey(t.key)}
                  onFocus={() => {
                    setFocusedIndex(idx);
                    setHoveredKey(t.key);
                  }}
                  onKeyDown={(e) => handleGridKeyDown(e, idx)}
                  onClick={() => handleSelectTheme(t.key)}
                  className="flex items-center gap-2.5 p-2 rounded-xl border text-left transition duration-150 cursor-pointer focus:outline-none focus-visible:ring-2"
                  style={{
                    backgroundColor: isActive || isPreviewed ? 'var(--primary-soft)' : 'var(--surface-2)',
                    borderColor: isActive ? 'var(--primary)' : isPreviewed ? 'var(--accent)' : 'var(--border)',
                    color: 'var(--text)',
                    boxShadow: isActive ? '0 0 0 1px var(--primary)' : 'none',
                  }}
                >
                  {/* Mini preview dots: bg, primary, accent */}
                  <span
                    className="w-8 h-8 rounded-lg border flex items-center justify-center gap-0.5 shrink-0 p-1"
                    style={{
                      backgroundColor: dots[0],
                      borderColor: 'rgba(148, 163, 184, 0.35)',
                    }}
                    aria-hidden="true"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: dots[1] }} />
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: dots[2] }} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-extrabold truncate" style={{ color: 'var(--text)' }}>
                        {t.name}
                      </span>
                      {isActive && (
                        <span
                          className="text-[10px] font-black shrink-0"
                          style={{ color: 'var(--primary)' }}
                          aria-label="Active theme"
                        >
                          ✓
                        </span>
                      )}
                    </span>
                    <span className="block text-[9px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {t.badge}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

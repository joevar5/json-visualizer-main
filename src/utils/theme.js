import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

// Light or dark, stored locally. Until the user picks one, follow the system.
const KEY = 'json-trace-theme';
const media = window.matchMedia('(prefers-color-scheme: light)');
const listeners = new Set();

const read = () => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch (e) { /* storage blocked: fall back to the system */ }
  return media.matches ? 'light' : 'dark';
};

let theme = read();
const apply = () => {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((l) => l());
};
apply();

media.addEventListener('change', () => {
  const next = read();
  if (next !== theme) { theme = next; apply(); }
});

const flip = () => {
  theme = theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEY, theme); } catch (e) { /* not persisted */ }
  apply();
};

// Circular reveal from the click point where the browser supports view transitions.
export const toggleTheme = (event) => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce) return flip();
  const root = document.documentElement.style;
  root.setProperty('--theme-x', `${event?.clientX ?? window.innerWidth}px`);
  root.setProperty('--theme-y', `${event?.clientY ?? 0}px`);
  // flushSync so React (icons, Monaco theme) re-renders before the new snapshot is taken.
  document.startViewTransition(() => flushSync(flip));
};

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useTheme = () => useSyncExternalStore(subscribe, () => theme);

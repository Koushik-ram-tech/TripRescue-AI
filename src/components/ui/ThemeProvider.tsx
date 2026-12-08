'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { MotionConfig } from 'framer-motion';
export type Theme = 'light' | 'dark' | 'system';
const key = 'triprescue-theme';
let volatileTheme: Theme = 'system';
let storageBlocked = false;
function read(): Theme {
  if (storageBlocked) return volatileTheme;
  try {
    const value = localStorage.getItem(key);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}
function apply() {
  const theme = read();
  document.documentElement.dataset.theme =
    theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
}
function subscribe(cb: () => void) {
  const media = matchMedia('(prefers-color-scheme: dark)');
  const update = () => {
    apply();
    cb();
  };
  window.addEventListener('storage', update);
  window.addEventListener('triprescue-theme-change', update);
  media.addEventListener('change', update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener('triprescue-theme-change', update);
    media.removeEventListener('change', update);
  };
}
export function setTheme(theme: Theme) {
  volatileTheme = theme;
  try {
    localStorage.setItem(key, theme);
  } catch {
    storageBlocked = true;
  }
  document.documentElement.dataset.theme =
    theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;
  window.dispatchEvent(new Event('triprescue-theme-change'));
}
export function useTheme() {
  return useSyncExternalStore(subscribe, read, () => 'system' as Theme);
}
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    apply();
    return subscribe(() => {});
  }, []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

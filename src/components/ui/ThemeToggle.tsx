'use client';
import { Moon, Sun, Monitor } from 'lucide-react';
import { setTheme, useTheme } from './ThemeProvider';
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system';
  const Icon = theme === 'system' ? Monitor : theme === 'dark' ? Moon : Sun;
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Theme: ${theme}. Switch to ${next} mode`}
      style={{
        border: '1px solid var(--line)',
        background: 'var(--panel)',
        color: 'var(--ink)',
        borderRadius: 100,
        padding: 10,
        display: 'flex',
        gap: 8,
        alignItems: 'center',
      }}
    >
      <Icon size={18} />
      <span className="sr-only">{theme}</span>
    </button>
  );
}

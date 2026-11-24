import { useEffect, useState } from 'react';

export type PageTheme = 'paper' | 'night';

const STORAGE_KEY = 'inkwell:page-theme';

export function usePageTheme(): [PageTheme, (theme: PageTheme) => void] {
  const [theme, setTheme] = useState<PageTheme>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'night' ? 'night' : 'paper';
    } catch {
      return 'paper';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  return [theme, setTheme];
}

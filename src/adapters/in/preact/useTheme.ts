import { useEffect, useState } from 'preact/hooks';

export type Theme = 'light' | 'dark';

/** index.html sets data-theme before first paint from the saved choice or, failing that, the system.
 *  Only an explicit toggle is saved, so a reviewer who never chose keeps following the system. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) || 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem('reviewer.theme', next);
    } catch {
      /* private mode: the choice is just not remembered */
    }
  };
  return [theme, toggle];
}

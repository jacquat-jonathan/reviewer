import { useEffect, useState } from 'preact/hooks';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type Layout = 'unified' | 'split';

export type Settings = {
  theme: ThemeChoice;
  layout: Layout;
  /** Code size in pixels. */
  fontSize: number;
  tabSize: number;
  wrap: boolean;
  highlight: boolean;
  collapseViewed: boolean;
  /** Leave viewed files out of the sidebar. */
  hideViewed: boolean;
  /** Added before and after every prompt. */
  promptBefore: string;
  promptAfter: string;
  /** Quote the commented code in the prompt. */
  promptCode: boolean;
};

export const FONT_SIZES = [12, 13, 14, 15, 16, 18, 20] as const;
export const TAB_SIZES = [2, 4, 8] as const;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  layout: 'unified',
  fontSize: 15,
  tabSize: 4,
  wrap: false,
  highlight: true,
  collapseViewed: true,
  hideViewed: false,
  promptBefore: '',
  promptAfter: '',
  promptCode: true,
};

const KEY = 'reviewer.settings';
// index.html reads this one before first paint, so the page never flashes the wrong theme.
const THEME_KEY = 'reviewer.theme';
const LEGACY_LAYOUT_KEY = 'reviewer.layout';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);
const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback);

export const promptOptions = (s: Settings) => ({ before: s.promptBefore, after: s.promptAfter, includeCode: s.promptCode });

/** Saved settings, each one checked on its own so a bad or missing value falls back to its default.
 *  Choices saved before the settings panel existed (theme, layout) are picked up too. */
export function loadSettings(): Settings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(read(KEY) ?? '{}');
    if (parsed && typeof parsed === 'object') saved = parsed as Record<string, unknown>;
  } catch {
    /* corrupt: use the defaults */
  }
  const d = DEFAULT_SETTINGS;
  return {
    theme: oneOf(read(THEME_KEY), ['light', 'dark'] as const, 'system'),
    layout: oneOf(saved.layout ?? read(LEGACY_LAYOUT_KEY), ['unified', 'split'] as const, d.layout),
    fontSize: oneOf(saved.fontSize, FONT_SIZES, d.fontSize as (typeof FONT_SIZES)[number]),
    tabSize: oneOf(saved.tabSize, TAB_SIZES, d.tabSize as (typeof TAB_SIZES)[number]),
    wrap: bool(saved.wrap, d.wrap),
    highlight: bool(saved.highlight, d.highlight),
    collapseViewed: bool(saved.collapseViewed, d.collapseViewed),
    hideViewed: bool(saved.hideViewed, d.hideViewed),
    promptBefore: text(saved.promptBefore, d.promptBefore),
    promptAfter: text(saved.promptAfter, d.promptAfter),
    promptCode: bool(saved.promptCode, d.promptCode),
  };
}

export function saveSettings(settings: Settings): void {
  try {
    const { theme, ...rest } = settings;
    localStorage.setItem(KEY, JSON.stringify(rest));
    if (theme === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* private mode: the settings apply but are not remembered */
  }
}

const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

export function resolvedTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return systemDark() ? 'dark' : 'light';
}

/** Put the settings on the root element, where theme.css reads them. */
export function applySettings(settings: Settings, root: HTMLElement = document.documentElement): void {
  root.dataset.theme = resolvedTheme(settings.theme);
  root.dataset.wrap = settings.wrap ? 'on' : 'off';
  root.dataset.highlight = settings.highlight ? 'on' : 'off';
  root.style.setProperty('--code-size', `${settings.fontSize}px`);
  root.style.setProperty('--tab-size', String(settings.tabSize));
}

export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => {
    applySettings(settings);
    if (settings.theme !== 'system' || typeof matchMedia !== 'function') return;
    // Following the system: switch along with it while the page is open.
    const query = matchMedia('(prefers-color-scheme: dark)');
    const follow = () => applySettings(settings);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, [settings]);
  const update = (change: Partial<Settings>) =>
    setSettings((current) => {
      const next = { ...current, ...change };
      saveSettings(next);
      return next;
    });
  return [settings, update];
}

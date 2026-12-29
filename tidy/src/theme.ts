/**
 * Access to pi's live global theme singleton. The theme proxy is not a public
 * export, so extensions read the well-known global symbol.
 */
const THEME_KEY = Symbol.for("@earendil-works/pi-coding-agent:theme");

export interface ThemeLike {
  readonly appearance?: "light" | "dark";
  fg(color: string, text: string): string;
  bold(text: string): string;
  bg?(color: string, text: string): string;
  italic?(text: string): string;
  getColorMode?(): string;
}

export function getTheme(): ThemeLike | undefined {
  return (globalThis as Record<symbol, ThemeLike | undefined>)[THEME_KEY];
}

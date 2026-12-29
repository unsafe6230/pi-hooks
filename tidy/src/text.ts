import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI/OSC escape sequences
const ESCAPE_RE = /\x1b(?:\[[0-9;:?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?)/g;

/** Visible text with ANSI/OSC escape sequences removed. */
export function visibleText(text: string): string {
  return text.replace(ESCAPE_RE, "");
}

/** `truncateToWidth`, but only for rows that actually overflow. */
export function clipToWidth(line: string, width: number, ellipsis = "…"): string {
  if (width <= 0) return "";
  return visibleWidth(line) <= width ? line : truncateToWidth(line, width, ellipsis);
}

export function padToWidth(line: string, width: number): string {
  const measured = visibleWidth(line);
  if (measured === width) return line;
  if (measured < width) return line + " ".repeat(width - measured);
  return truncateToWidth(line, width);
}

export function sameLines(
  cached: readonly string[] | undefined,
  lines: readonly string[],
): boolean {
  if (!cached || cached.length !== lines.length) return false;
  for (let i = 0; i < lines.length; i++) if (cached[i] !== lines[i]) return false;
  return true;
}

function isBlankRow(line: string): boolean {
  return visibleText(line).trim() === "";
}

/** Index range left after dropping blank rows at both ends. */
export function blankEdges(lines: readonly string[]): { start: number; end: number } {
  let start = 0;
  let end = lines.length;
  while (start < end && isBlankRow(lines[start]!)) start++;
  while (end > start && isBlankRow(lines[end - 1]!)) end--;
  return { start, end };
}

export function trimBlankEdges(lines: string[]): string[] {
  const { start, end } = blankEdges(lines);
  return start === 0 && end === lines.length ? lines : lines.slice(start, end);
}

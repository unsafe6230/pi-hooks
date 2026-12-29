import { visibleWidth } from "@earendil-works/pi-tui";
import { clipToWidth } from "./text.ts";
import type { ThemeLike } from "./theme.ts";
import { toolKindName, type BreakdownEntry, type GroupSummary } from "./groups.ts";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 60_000) return `${(Math.round(ms / 100) / 10).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m${seconds.toString().padStart(2, "0")}s`;
}

/** `▸ 4 calls · bash×3 read×1 · 0.5s` / `▾ ...` when open. */
export function formatGroupLine(
  summary: GroupSummary,
  theme: ThemeLike,
  options: { open?: boolean; hovered?: boolean } = {},
): string {
  const open = options.open === true;
  const glyph = open ? "▾" : options.hovered ? "▶" : "▸";
  const calls = `${summary.count} ${summary.count === 1 ? "call" : "calls"}`;
  const parts: string[] = [
    open
      ? `${theme.fg("accent", glyph)} ${theme.fg("toolTitle", calls)}`
      : theme.fg("muted", `${glyph} ${calls}`),
  ];
  if (summary.thoughts > 0) {
    parts.push(theme.fg("thinkingText", plural(summary.thoughts, "thought")));
  }
  if (summary.breakdown.length > 0) {
    parts.push(
      summary.breakdown
        .map((entry: BreakdownEntry) => theme.fg("toolTitle", `${entry.name}×${entry.count}`))
        .join(theme.fg("muted", "  ")),
    );
  }
  if (summary.failed > 0) parts.push(theme.fg("error", `${summary.failed} failed`));
  if (summary.running) {
    parts.push(theme.fg("warning", `running ${summary.running}`));
  } else if (summary.durationMs > 0) {
    parts.push(theme.fg("muted", formatDuration(summary.durationMs)));
  }
  return parts.join(theme.fg("muted", " · "));
}

interface ToolLike {
  toolName: string;
  args?: unknown;
  isPartial: boolean;
  result?: { isError?: boolean; durationMs?: number; content?: unknown; details?: unknown };
}

function resultText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { type: string; text: string } =>
        !!block &&
        typeof block === "object" &&
        (block as any).type === "text" &&
        typeof (block as any).text === "string",
    )
    .map((block) => block.text)
    .join("\n");
}

function hasImage(content: unknown): boolean {
  return Array.isArray(content) && content.some((block) => (block as any)?.type === "image");
}

function realLines(text: string): string[] {
  return text
    .split("\n")
    .filter(
      (line) =>
        line.trim() &&
        line.trim() !== "(no output)" &&
        !/^\[Showing /.test(line) &&
        !/^Command (exited with code|terminated)/.test(line),
    );
}

function outputLines(text: string, details: unknown): number {
  const truncation = (
    details as { truncation?: { truncated?: unknown; totalLines?: unknown } } | undefined
  )?.truncation;
  if (truncation?.truncated === true && typeof truncation.totalLines === "number") {
    return truncation.totalLines;
  }
  return realLines(text).length;
}

export function summarizeResult(toolName: string, result: ToolLike["result"]): string {
  if (!result) return "";
  if (toolName === "read" && !result.isError && hasImage(result.content)) return "image";
  const text = resultText(result.content);
  switch (toolName) {
    case "bash": {
      const code = /Command exited with code (\d+)/.exec(text)?.[1];
      if (result.isError) return code ? `exit ${code}` : "";
      const lines = outputLines(text, result.details);
      return lines > 0 ? plural(lines, "line") : "no output";
    }
    case "read":
      return result.isError ? "" : plural(outputLines(text, result.details), "line");
    case "grep":
      if (result.isError) return "";
      return text.trim() === "No matches found"
        ? "no matches"
        : plural(outputLines(text, result.details), "match", "matches");
    case "find":
      if (result.isError) return "";
      return /^No files found/.test(text.trim())
        ? "no files"
        : plural(outputLines(text, result.details), "file");
    case "ls":
      if (result.isError) return "";
      return text.trim() === "(empty directory)"
        ? "empty"
        : plural(outputLines(text, result.details), "entry", "entries");
    default:
      return "";
  }
}

const CD_PREFIX = /^cd\s+(?:"([^"$`]+)"|'([^']+)'|([^\s;&|'"`$()]+))(\s*(?:&&|;)\s*)(?=\S)/;

function shortenCd(line: string): string {
  const match = CD_PREFIX.exec(line);
  if (!match) return line;
  const path = match[1] ?? match[2] ?? match[3]!;
  const last = path.replace(/\/+$/, "").split("/").pop();
  if (!last || last === "." || last === "..") return line;
  const short = `…/${last}`;
  if (short.length >= path.length) return line;
  return `cd ${short}${match[4]}${line.slice(match[0].length)}`;
}

function argParts(args: unknown): { text: string; suffix: string } {
  if (!args || typeof args !== "object") return { text: "", suffix: "" };
  const record = args as Record<string, unknown>;
  const command = typeof record.command === "string" ? record.command : undefined;
  if (command) {
    const lines = command.split("\n");
    const first = shortenCd(lines[0]!.trim());
    const count = lines.length - 1;
    return { text: first, suffix: count > 0 ? ` (+${count} lines)` : "" };
  }
  for (const key of ["path", "file_path", "filePath", "pattern", "url", "query"]) {
    const value = record[key];
    if (typeof value === "string" && value) return { text: value, suffix: "" };
  }
  for (const value of Object.values(record)) {
    if (typeof value === "string" && value) {
      const lines = value.split("\n");
      const count = lines.length - 1;
      return { text: lines[0]!.trim(), suffix: count > 0 ? ` (+${count} lines)` : "" };
    }
  }
  return { text: "", suffix: "" };
}

export function summarizeArgs(args: unknown, maxWidth = 60): string {
  const { text, suffix } = argParts(args);
  if (!text) return "";
  return `${clipToWidth(text, maxWidth, "…")}${suffix}`;
}

export interface Align {
  name: number;
  note: number;
  duration: number;
}

export function groupAlign(members: readonly ToolLike[]): Align {
  let name = 4;
  let note = 0;
  let duration = 0;
  for (const member of members) {
    name = Math.max(name, visibleWidth(member.toolName));
    note = Math.max(
      note,
      visibleWidth(member.isPartial ? "" : summarizeResult(member.toolName, member.result)),
    );
    const d = member.isPartial ? 0 : (member.result?.durationMs ?? 0);
    duration = Math.max(duration, visibleWidth(d > 0 ? formatDuration(d) : ""));
  }
  return { name: Math.min(name, 14), note, duration };
}

/** One compact row for a call: ` ✓ bash npm test  12 lines · 0.5s` (color from pi's theme). */
export function formatToolRows(
  tool: ToolLike,
  theme: ThemeLike,
  options: { width?: number; align?: Align; hovered?: boolean } = {},
): string[] {
  const isPartial = tool.isPartial;
  const isError = !isPartial && tool.result?.isError === true;
  const status = isPartial
    ? theme.fg("muted", "…")
    : isError
      ? theme.fg("error", "✗")
      : theme.fg("success", "✓");
  const pad = options.align ? Math.max(0, options.align.name - visibleWidth(tool.toolName)) : 0;
  const head = ` ${status} ${theme.fg("toolTitle", tool.toolName)}${" ".repeat(pad)}`;
  const { text, suffix } = isPartial ? { text: "", suffix: "" } : argParts(tool.args);
  const note = isPartial ? "" : summarizeResult(tool.toolName, tool.result);
  const durationMs = tool.result?.durationMs;
  const duration =
    !isPartial && typeof durationMs === "number" && durationMs > 0
      ? formatDuration(durationMs)
      : "";
  const hint = options.hovered ? theme.fg("muted", "  ›") : "";
  const tailParts = [note, duration].filter(Boolean);
  const tail = tailParts.length > 0 ? tailParts.join(theme.fg("muted", " · ")) : "";
  const width = options.width;

  if (typeof width !== "number") {
    const arg = text ? theme.fg("toolOutput", ` ${text}${suffix}`) : "";
    const tailText = tail ? `  ${theme.fg("muted", tail)}` : "";
    return [`${head}${arg}${tailText}${hint}`];
  }

  const tailText = tail ? `  ${theme.fg("muted", tail)}` : "";
  const fixed = visibleWidth(head) + visibleWidth(hint);
  const keepTail = tailText !== "" && width - fixed - visibleWidth(tailText) >= 12;
  let budget = width - fixed - (keepTail ? visibleWidth(tailText) : 0);
  let shownSuffix = suffix;
  if (budget - visibleWidth(suffix) < 12) {
    shownSuffix = "";
    budget += visibleWidth(suffix);
  }
  const shown =
    text && budget > 1 ? clipToWidth(text, budget - visibleWidth(shownSuffix), "…") : "";
  const arg = shown ? theme.fg("toolOutput", ` ${shown}${shownSuffix}`) : "";
  if (!keepTail) return [clipToWidth(`${head}${arg}${hint}`, width, "…")];
  const gap = Math.max(
    0,
    width - visibleWidth(head) - visibleWidth(arg) - visibleWidth(hint) - visibleWidth(tailText),
  );
  return [clipToWidth(`${head}${arg}${" ".repeat(gap)}${tailText}${hint}`, width, "…")];
}

export { toolKindName };

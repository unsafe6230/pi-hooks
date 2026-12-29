import { Container, MouseRegion } from "@earendil-works/pi-tui";
import { AssistantMessageComponent, UserMessageComponent } from "@earendil-works/pi-coding-agent";
import {
  classifyAssistant,
  closeGroup,
  currentGroupHasEntries,
  groupFor,
  noteBoundary,
  openGroup,
  planFor,
  planForCarrier,
  releaseCarrier,
  summaryFor,
  takeLateJoin,
  thinkingRuns,
  type GroupedTool,
} from "./groups.ts";
import { hoverBand, hoveredRow, lastRenderer, markHoverClaimed, setHover } from "./hover.ts";
import { formatGroupLine, formatToolRows, groupAlign } from "./lines.ts";
import { clipToWidth, trimBlankEdges, visibleText } from "./text.ts";
import { getTheme, type ThemeLike } from "./theme.ts";

const BOUNDARY_WRAPPER = Symbol.for("pi-tidy-minimal:boundary");
const CARRIER_MOUSE = Symbol.for("pi-tidy-minimal:carrier-mouse");
const OSC133_START = "\x1b]133;A\x07";
const OSC133_END = "\x1b]133;B\x07";
const OSC133_FINAL = "\x1b]133;C\x07";

interface CarrierRowState {
  headerRow: number | null;
  thoughtRows: Array<{ row: number; index: number }>;
}
const carrierRowState = new WeakMap<object, CarrierRowState>();
const hoveredThoughtRow = new WeakMap<object, number>();

/** Render one grouped tool's rows. Returns [] while it is hidden inside a folded group. */
export function renderGroupedTool(
  tool: GroupedTool,
  width: number,
  theme: ThemeLike,
  renderFullBody: (width: number) => string[],
): string[] {
  const plan = planFor(tool);
  if (takeLateJoin()) tool.ui?.requestRender?.();
  if (!plan.header && !plan.line && !plan.full) return [];

  const lines: string[] = [];
  if (plan.header) {
    const summary = summaryFor(tool);
    if (!summary) return [];
    const hov = hoveredRow(tool) === "header";
    const line = formatGroupLine(summary, theme, { open: plan.header === "open", hovered: hov });
    lines.push("");
    lines.push(hov ? hoverBand(line, width, theme) : clipToWidth(line, width, "…"));
  }

  if (plan.line || plan.full) {
    const align = groupAlign(groupFor(tool));
    const hov = hoveredRow(tool) === "row";
    const row = formatToolRows(tool, theme, { width: Math.max(4, width - 2), align, hovered: hov });
    const rendered = ` ${row[0] ?? ""}`;
    lines.push(
      hov
        ? hoverBand(clipToWidth(rendered, width, "…"), width, theme)
        : clipToWidth(rendered, width, "…"),
    );
    if (plan.full) {
      const body = renderFullBody(Math.max(4, width - 2));
      for (const line of body) {
        if (!line) lines.push("");
        else lines.push(clipToWidth(` ${line}`, width, "…"));
      }
    }
  }
  return lines;
}

function ensureHiddenThinking(component: any): void {
  if (component.hideThinkingBlock === true && component.hiddenThinkingLabel === "") return;
  component.hideThinkingBlock = true;
  component.hiddenThinkingLabel = "";
  component.updateContent?.(component.lastMessage);
}

function thinkingRegions(component: any): MouseRegion[] {
  const kids = component.contentContainer?.children;
  if (!Array.isArray(kids)) return [];
  return kids.filter((kid: unknown) => kid instanceof MouseRegion) as MouseRegion[];
}

/** The pi MouseRegion child for thinking run `index`, only while it is expanded. */
function thinkingBodyChild(
  component: any,
  index: number,
  overrides: Map<number, boolean> | undefined,
): MouseRegion | undefined {
  if (overrides?.get?.(index) !== false) return undefined;
  let ordinal = 0;
  for (let i = 0; i < index; i++) if (overrides?.get?.(i) === false) ordinal++;
  return thinkingRegions(component)[ordinal];
}

function previewLine(text: string, width: number): string {
  const flat = visibleText(text).replace(/\s+/g, " ").trim();
  return flat ? `  ${clipToWidth(flat, Math.max(1, width - 20), "…")}` : "";
}

function drawThinkingRows(
  component: any,
  runs: readonly string[],
  width: number,
  theme: ThemeLike,
  state: CarrierRowState,
  lines: string[],
): void {
  const overrides = component.thinkingVisibilityOverrides as Map<number, boolean> | undefined;
  for (let index = 0; index < runs.length; index++) {
    const open = overrides?.get?.(index) === false;
    const marker = open ? "▾" : "▸";
    const preview = open ? "" : theme.fg("dim", previewLine(runs[index] ?? "", width));
    const row = `  ${theme.fg("thinkingText", marker)} ${theme.fg("thinkingText", "thinking")}${preview}`;
    const hov = hoveredRow(component) === "row" && hoveredThoughtRow.get(component) === index;
    const shown = hov ? hoverBand(row, width, theme) : clipToWidth(row, width, "…");
    state.thoughtRows.push({ row: lines.length, index });
    lines.push(shown);
    if (open) {
      const child = thinkingBodyChild(component, index, overrides);
      const body = child
        ? trimBlankEdges(child.render(Math.max(4, width - 2)) as string[])
        : (runs[index] ?? "").split("\n");
      for (const line of body) {
        lines.push(line ? clipToWidth(`  ${line}`, width, "…") : "");
      }
    }
  }
}

/** A carrier message (thinking + tool calls): its thinking rows live inside the group fold. */
export function renderCarrier(component: any, width: number, theme: ThemeLike): string[] {
  ensureHiddenThinking(component);
  const runs = thinkingRuns(component.lastMessage);
  const plan = planForCarrier(component);
  if (takeLateJoin()) lastRenderer()?.requestRender?.();
  const lines: string[] = [];
  const state: CarrierRowState = { headerRow: null, thoughtRows: [] };

  if (plan.header) {
    const summary = summaryFor(component);
    if (summary) {
      const hov = hoveredRow(component) === "header";
      const line = formatGroupLine(summary, theme, {
        open: plan.header === "open",
        hovered: hov,
      });
      lines.push("");
      state.headerRow = lines.length;
      lines.push(hov ? hoverBand(line, width, theme) : clipToWidth(line, width, "…"));
    }
  }

  if (plan.level === 1 && runs.length > 0)
    drawThinkingRows(component, runs, width, theme, state, lines);

  carrierRowState.set(component, state);
  installCarrierMouse(component);
  return lines;
}

/** pi renders the text of an assistant message from its non-thinking children. */
function renderAssistantTextLines(component: any, width: number): string[] {
  const kids = component.contentContainer?.children;
  if (!Array.isArray(kids)) return [];
  const out: string[] = [];
  let pendingBlank = false;
  for (const kid of kids) {
    if (kid instanceof MouseRegion) continue;
    const lines = kid.render(width) as string[];
    if (lines.length === 1 && visibleText(lines[0] ?? "").trim() === "") {
      pendingBlank = true;
      continue;
    }
    if (pendingBlank) {
      out.push("");
      pendingBlank = false;
    }
    out.push(...lines);
  }
  if (out.length > 0 && !component.hasToolCalls) {
    out[0] = OSC133_START + out[0];
    out[out.length - 1] = OSC133_END + OSC133_FINAL + out[out.length - 1];
  }
  return out;
}

/**
 * A boundary assistant message that carries thinking: its thinking joins the
 * preceding tool group, while its text still renders like pi's own message.
 */
function renderBoundaryWithThinking(component: any, width: number, theme: ThemeLike): string[] {
  ensureHiddenThinking(component);
  const runs = thinkingRuns(component.lastMessage);
  const hasPrevious = currentGroupHasEntries();
  const plan = hasPrevious ? planForCarrier(component) : { header: null, level: 0 as const };
  if (takeLateJoin()) lastRenderer()?.requestRender?.();
  const lines: string[] = [];
  const state: CarrierRowState = { headerRow: null, thoughtRows: [] };

  if (plan.header) {
    const summary = summaryFor(component);
    if (summary) {
      const hov = hoveredRow(component) === "header";
      const line = formatGroupLine(summary, theme, {
        open: plan.header === "open",
        hovered: hov,
      });
      lines.push("");
      state.headerRow = lines.length;
      lines.push(hov ? hoverBand(line, width, theme) : clipToWidth(line, width, "…"));
    }
  }

  // Standing alone (no preceding group) the row stays visible above the text.
  if (runs.length > 0 && (!hasPrevious || plan.level === 1)) {
    drawThinkingRows(component, runs, width, theme, state, lines);
  }

  lines.push(...renderAssistantTextLines(component, width));
  carrierRowState.set(component, state);
  installCarrierMouse(component);
  return lines;
}

function installCarrierMouse(component: any): void {
  if (component[CARRIER_MOUSE]) return;
  component[CARRIER_MOUSE] = true;
  component.handleMouse = (event: any) => {
    const state = carrierRowState.get(component) as CarrierRowState | undefined;
    if (!state) return undefined;
    const y = typeof event?.y === "number" ? event.y : -1;

    if (event?.type === "move") {
      if (state.headerRow !== null && y === state.headerRow) {
        markHoverClaimed();
        setHover(component, "header", lastRenderer());
        lastRenderer()?.requestRender?.();
        return undefined;
      }
      const hit = state.thoughtRows.find((entry) => entry.row === y);
      if (hit) {
        markHoverClaimed();
        hoveredThoughtRow.set(component, hit.index);
        setHover(component, "row", lastRenderer());
        lastRenderer()?.requestRender?.();
        return undefined;
      }
      return undefined;
    }

    if (event?.type !== "click" || (event.button !== "left" && event.button !== 0)) {
      return undefined;
    }

    if (state.headerRow !== null && y === state.headerRow) {
      const plan = planForCarrier(component);
      if (plan.header === "closed") openGroup(component);
      else for (const member of closeGroup(component)) member.setExpanded(false);
      setHover(null, null);
      lastRenderer()?.requestRender?.();
      return { handled: true };
    }

    const hit = state.thoughtRows.find((entry) => entry.row === y);
    if (hit) {
      const overrides = component.thinkingVisibilityOverrides as Map<number, boolean> | undefined;
      const visible = overrides?.get?.(hit.index) === false;
      // `false` means shown in pi's override map; clicking a collapsed row shows it.
      overrides?.set?.(hit.index, visible);
      component.updateContent?.(component.lastMessage);
      component.invalidate?.();
      setHover(null, null);
      lastRenderer()?.requestRender?.();
      return { handled: true };
    }
    return undefined;
  };
}

export interface MouseRouting {
  asPointer<T>(fn: () => T): T;
}

/** Route a mouse event on our rows. Returns true when the event was consumed. */
export function routeGroupedMouse(tool: GroupedTool, event: any, routing: MouseRouting): boolean {
  const plan = planFor(tool);
  if (!plan.header && !plan.line && !plan.full) return false;
  const click = event?.type === "click" && (event.button === "left" || event.button === 0);
  const y = typeof event?.y === "number" ? event.y : -1;

  if (event?.type === "move") {
    markHoverClaimed();
    if (plan.header && y === 1) {
      if (setHover(tool, "header", tool.ui)) tool.ui?.requestRender?.();
    } else if ((plan.line || plan.full) && y === (plan.header ? 2 : 0)) {
      if (setHover(tool, "row", tool.ui)) tool.ui?.requestRender?.();
    } else if (setHover(null, null)) {
      tool.ui?.requestRender?.();
    }
    return false;
  }

  if (!click) return false;

  if (plan.header && y === 1) {
    if (plan.header === "closed") openGroup(tool);
    else {
      for (const member of closeGroup(tool)) {
        routing.asPointer(() => member.setExpanded(false));
      }
    }
    setHover(null, null);
    tool.ui?.requestRender?.();
    return true;
  }

  const rowY = plan.header ? 2 : 0;
  if ((plan.line || plan.full) && y === rowY) {
    if (plan.full) {
      routing.asPointer(() => tool.setExpanded(false));
    } else {
      openGroup(tool);
      routing.asPointer(() => tool.setExpanded(true));
    }
    setHover(null, null);
    tool.ui?.requestRender?.();
    return true;
  }
  return false;
}

/**
 * Fold thinking by default using pi's own hidden-thinking label + click
 * toggle. For boundary/plain messages that keep pi's native label.
 */
function foldThinking(component: any): void {
  if (!component.lastMessage || thinkingRuns(component.lastMessage).length === 0) return;
  if (component.hideThinkingBlock !== true) {
    component.hideThinkingBlock = true;
    component.updateContent?.(component.lastMessage);
  }
}

/** pi's own AssistantMessageComponent render, without stale wrappers from an earlier load. */
function rawAssistantRender(component: any, width: number): string[] {
  const lines = Container.prototype.render.call(component, width) as string[];
  if (component.hasToolCalls || lines.length === 0) return lines;
  if (component.zoneLines?.source !== lines) {
    const zoned = [...lines];
    zoned[0] = OSC133_START + zoned[0];
    zoned[zoned.length - 1] = OSC133_END + OSC133_FINAL + zoned[zoned.length - 1];
    component.zoneLines = { source: lines, lines: zoned };
  }
  return component.zoneLines.lines;
}

/** pi's own UserMessageComponent render. */
function rawUserRender(component: any, width: number): string[] {
  const lines = Container.prototype.render.call(component, width) as string[];
  if (lines.length === 0) return lines;
  if (component.zoneLines?.source !== lines) {
    const zoned = [...lines];
    zoned[0] = OSC133_START + zoned[0];
    zoned[zoned.length - 1] = OSC133_END + OSC133_FINAL + zoned[zoned.length - 1];
    component.zoneLines = { source: lines, lines: zoned };
  }
  return component.zoneLines.lines;
}

function installAssistantBoundary(): void {
  const proto = (AssistantMessageComponent as any)?.prototype;
  if (!proto) return;
  const wrapped = function (this: any, ...args: any[]) {
    const width = typeof args[0] === "number" ? args[0] : 80;
    const theme = getTheme();
    const role = classifyAssistant(this.lastMessage);
    const runs = thinkingRuns(this.lastMessage);
    if (role === "carrier") {
      if (!theme) return rawAssistantRender(this, width);
      return renderCarrier(this, width, theme);
    }
    if (role === "boundary" && runs.length > 0 && theme) {
      const lines = renderBoundaryWithThinking(this, width, theme);
      // Keep the thinking attached to the preceding group, but following tools
      // start a new group because this message carries visible text.
      noteBoundary(this, true);
      return lines;
    }
    if (role === "boundary") {
      releaseCarrier(this);
      noteBoundary(this);
    }
    foldThinking(this);
    return rawAssistantRender(this, width);
  };
  (wrapped as any)[BOUNDARY_WRAPPER] = true;
  proto.render = wrapped;
}

function installUserBoundary(): void {
  const proto = (UserMessageComponent as any)?.prototype;
  if (!proto) return;
  const wrapped = function (this: any, ...args: any[]) {
    const width = typeof args[0] === "number" ? args[0] : 80;
    noteBoundary(this);
    return rawUserRender(this, width);
  };
  (wrapped as any)[BOUNDARY_WRAPPER] = true;
  proto.render = wrapped;
}

export function installGroupBoundaries(): void {
  installAssistantBoundary();
  installUserBoundary();
}

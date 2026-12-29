import { TuiAltScreen } from "@earendil-works/pi-tui";
import { padToWidth } from "./text.ts";
import type { ThemeLike } from "./theme.ts";

export type HoverRow = "header" | "row";

type Renderer = { requestRender?(): void };

let lastUi: Renderer | undefined;

export function rememberRenderer(ui: Renderer): void {
  lastUi = ui;
}

export function lastRenderer(): Renderer | undefined {
  return lastUi;
}

let hoverState: { tool: object | null; row: HoverRow | null; ui?: Renderer } = {
  tool: null,
  row: null,
};
let hoverClaimed = false;
let hoverTracking = false;

export function hoverIsTracked(): boolean {
  return hoverTracking;
}

export function markHoverClaimed(): void {
  hoverClaimed = true;
}

export function setHover(tool: object | null, row: HoverRow | null, ui?: Renderer): boolean {
  if (hoverState.tool === tool && hoverState.row === row) {
    if (ui) hoverState.ui = ui;
    return false;
  }
  hoverState = { tool, row, ui: ui ?? hoverState.ui };
  return true;
}

function clearHover(): boolean {
  if (!hoverState.tool) return false;
  hoverState = { tool: null, row: null, ui: hoverState.ui };
  hoverState.ui?.requestRender?.();
  return true;
}

let hoverRenderer: Renderer | undefined;

export function requestHoverRender(): void {
  lastUi?.requestRender?.();
  hoverRenderer?.requestRender?.();
}

export function hoveredRow(target: object): HoverRow | null {
  return hoverState.tool === target ? hoverState.row : null;
}

export function isRowHovered(target: object, row: HoverRow): boolean {
  return hoverState.tool === target && hoverState.row === row;
}

/** A full-width band behind the row: the whole row is the click target. */
export function hoverBand(line: string, width: number, theme: ThemeLike): string {
  const padded = padToWidth(line, width);
  return theme.bg ? theme.bg("selectedBg", padded) : padded;
}

const HOVER_HOOK = Symbol.for("pi-tidy-minimal:hover-hook");

export function installHoverTracking(): void {
  const proto = (TuiAltScreen as unknown as { prototype?: Record<PropertyKey, any> })?.prototype;
  if (!proto) return;
  const original = proto.handleMouseEvent;
  if (typeof original !== "function") return;
  proto.handleMouseEvent = function (this: { requestRender?(): void }, raw: unknown) {
    hoverRenderer = this;
    hoverClaimed = false;
    const result = original.call(this, raw);
    if (!hoverClaimed && clearHover()) requestHoverRender();
    return result;
  };
  proto[HOVER_HOOK] = true;
  hoverTracking = true;
}

import { ToolExecutionComponent } from "@earendil-works/pi-coding-agent";
import { Container } from "@earendil-works/pi-tui";
import { noteSetExpanded, planFor, type GroupedTool } from "./groups.ts";
import { installHoverTracking, rememberRenderer } from "./hover.ts";
import { getTheme } from "./theme.ts";
import { trimBlankEdges } from "./text.ts";
import {
  installGroupBoundaries,
  renderGroupedTool,
  routeGroupedMouse,
  type MouseRouting,
} from "./view.ts";

interface ToolBoxInternals extends GroupedTool {
  hideComponent?: boolean;
  imageComponents?: Array<{ render(width: number): string[] }>;
  imageSpacers?: Array<{ render(width: number): string[] }>;
  contentBox?: { render(width: number): string[] };
  contentText?: { render(width: number): string[] };
  selfRenderContainer?: {
    render(width: number): string[];
    handleMouse?(event: any): unknown;
  };
  hasRendererDefinition?(): boolean;
  getRenderShell?(): "default" | "self";
  argsPending?: boolean;
  updateDisplay?(): void;
  selfLines?: { source: unknown; lines: string[] };
  selfRenderHeight?: number;
}

/** pi's own body for a tool box, without its call row (the compact row already names the call). */
function renderFullBody(tool: ToolBoxInternals, width: number): string[] {
  let source: { render(width: number): string[] } | undefined;
  if (!tool.hasRendererDefinition?.()) source = tool.contentText;
  else if (tool.getRenderShell?.() === "self") source = tool.selfRenderContainer;
  else source = tool.contentBox;
  if (!source || typeof source.render !== "function") return [];
  let rows = trimBlankEdges(source.render(width));
  // The first row is pi's call row; the row above it already carries the call.
  if (rows.length > 0) rows = rows.slice(1);
  rows = trimBlankEdges(rows);
  const out = [...rows];
  const images = tool.imageComponents ?? [];
  for (let i = 0; i < images.length; i++) {
    const spacer = tool.imageSpacers?.[i];
    if (spacer) out.push(...spacer.render(width));
    out.push(...images[i]!.render(width));
  }
  return out;
}

/** pi's own ToolExecutionComponent render, independent of wrappers from earlier loads. */
function rawToolRender(tool: ToolBoxInternals, width: number): string[] {
  if (tool.argsPending) tool.updateDisplay?.();
  if (tool.hideComponent) {
    tool.selfLines = undefined;
    return [];
  }
  if (tool.hasRendererDefinition?.() && tool.getRenderShell?.() === "self") {
    const contentLines = tool.selfRenderContainer?.render(width) ?? [];
    tool.selfRenderHeight = contentLines.length;
    const images = tool.imageComponents ?? [];
    if (contentLines.length === 0 && images.length === 0) {
      tool.selfLines = undefined;
      return [];
    }
    if (images.length === 0 && tool.selfLines?.source === contentLines) {
      return tool.selfLines.lines;
    }
    const lines: string[] = [];
    if (contentLines.length > 0) {
      lines.push("");
      for (const line of contentLines) lines.push(line);
    }
    for (let i = 0; i < images.length; i++) {
      const spacer = tool.imageSpacers?.[i];
      if (spacer) lines.push(...spacer.render(width));
      lines.push(...images[i]!.render(width));
    }
    tool.selfLines = images.length === 0 ? { source: contentLines, lines } : undefined;
    return lines;
  }
  return Container.prototype.render.call(tool, width) as string[];
}

/** pi's own ToolExecutionComponent mouse routing. */
function rawToolHandleMouse(tool: ToolBoxInternals, event: any): unknown {
  if (!tool.hasRendererDefinition?.() || tool.getRenderShell?.() !== "self") {
    return Container.prototype.handleMouse.call(tool, event);
  }
  if (typeof event?.y !== "number" || event.y <= 0 || event.y > (tool.selfRenderHeight ?? 0)) {
    return undefined;
  }
  return tool.selfRenderContainer?.handleMouse?.({
    ...event,
    y: event.y - 1,
    height: tool.selfRenderHeight,
  });
}

function rawSetExpanded(tool: ToolBoxInternals, expanded: boolean): void {
  tool.expanded = expanded;
  tool.updateDisplay?.();
}

const LEGACY_CONTAINER_SPACING_PATCH = Symbol.for("pi-tidy-minimal:raw-container-render");

/** Remove the old user-message spacer patch that may still be attached after /reload. */
function restoreLegacyContainerSpacing(): void {
  const proto = Container.prototype as any;
  const raw = proto[LEGACY_CONTAINER_SPACING_PATCH];
  if (typeof raw !== "function") return;
  proto.render = raw;
  delete proto[LEGACY_CONTAINER_SPACING_PATCH];
}

export function patchToolBoxFrames(): void {
  restoreLegacyContainerSpacing();
  installGroupBoundaries();
  installHoverTracking();

  const proto = ToolExecutionComponent.prototype as unknown as ToolBoxInternals & {
    render(width: number): string[];
    handleMouse?(event: any): unknown;
    setExpanded(expanded: boolean): void;
  } & Record<PropertyKey, any>;

  // >0 while our own pointer-driven expand/collapse runs: pi's setExpanded must
  // not be mistaken for ctrl+o's expand-all/collapse-all.
  let pointerDepth = 0;
  const asPointer = <T>(fn: () => T): T => {
    pointerDepth++;
    try {
      return fn();
    } finally {
      pointerDepth--;
    }
  };
  const routing: MouseRouting = { asPointer };

  proto.render = function (this: ToolBoxInternals, width: number): string[] {
    const theme = getTheme();
    if (!theme) return rawToolRender(this, width);
    if (this.hideComponent) return [];
    try {
      if (this.ui) rememberRenderer(this.ui);
      return renderGroupedTool(this, width, theme, (w) => renderFullBody(this, w));
    } catch {
      return rawToolRender(this, width);
    }
  };

  proto.handleMouse = function (this: ToolBoxInternals, event: any): unknown {
    try {
      if (routeGroupedMouse(this, event, routing)) return { handled: true, render: true };
      // Clicks inside an opened body are pi's own: translate the y offset of our
      // compact header/row so a native result region can still answer.
      if (typeof event?.y === "number" && event.y >= 0) {
        const plan = planFor(this);
        if (plan.full) {
          const offset = plan.header ? 3 : 1;
          if (event.y >= offset) {
            return rawToolHandleMouse(this, { ...event, y: event.y - offset });
          }
        }
      }
      return undefined;
    } catch {
      return rawToolHandleMouse(this, event);
    }
  };

  proto.setExpanded = function (this: ToolBoxInternals, expanded: boolean): void {
    if (pointerDepth === 0) noteSetExpanded(this, expanded, false);
    rawSetExpanded(this, expanded);
  };
}

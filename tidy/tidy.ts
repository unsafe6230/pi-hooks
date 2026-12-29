/**
 * Minimal pi-tidy: folds tool calls and thinking while leaving every other
 * surface to pi's own rendering (colors, syntax highlighting, spacing, boxes).
 *
 * Tool calls fold to one summary line per assistant segment; clicking opens a
 * compact row per call, and clicking a row shows pi's own output underneath.
 * Thinking blocks stay folded to pi's own clickable label and expand on click.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { patchToolBoxFrames } from "./src/frame.ts";

export default function (_pi: ExtensionAPI): void {
  patchToolBoxFrames();
}

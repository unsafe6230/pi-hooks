/**
 * Tool-call folding state. A group is the tool calls between two boundaries
 * (a user message or an assistant message with visible text). Membership is
 * resolved at render time from transcript order, which also makes it survive a
 * session reload.
 *
 * Levels:
 *   0  folded summary line
 *   1  one compact row per call; a row opens level 2
 *   2  compact row plus the tool's native (pi) output underneath
 */

export interface ToolResult {
  isError?: boolean;
  durationMs?: number;
  content?: unknown;
  details?: unknown;
}

export interface GroupedTool {
  toolName: string;
  toolCallId?: string;
  args?: unknown;
  isPartial: boolean;
  expanded: boolean;
  result?: ToolResult;
  ui?: { requestRender?(): void };
  setExpanded(expanded: boolean): void;
}

export interface BreakdownEntry {
  name: string;
  count: number;
}

export interface GroupSummary {
  count: number;
  breakdown: BreakdownEntry[];
  thoughts: number;
  durationMs: number;
  running?: string;
  failed: number;
}

export interface ViewPlan {
  header: "closed" | "open" | null;
  line: boolean;
  full: boolean;
}

export type AssistantRole = "boundary" | "carrier" | "plain";

interface AssistantMessageLike {
  content?: unknown;
  stopReason?: unknown;
}

export function classifyAssistant(message: AssistantMessageLike | undefined): AssistantRole {
  if (!message) return "plain";
  if (!Array.isArray(message.content)) return "boundary";
  let hasToolCall = false;
  let hasThinking = false;
  for (const block of message.content as Array<{
    type?: unknown;
    text?: unknown;
    thinking?: unknown;
  }>) {
    if (block?.type === "text" && typeof block.text === "string" && block.text.trim())
      return "boundary";
    if (block?.type === "toolCall") hasToolCall = true;
    if (block?.type === "thinking" && typeof block.thinking === "string" && block.thinking.trim())
      hasThinking = true;
  }
  if ((hasToolCall || hasThinking) && message.stopReason !== "length") return "carrier";
  return "plain";
}

export function thinkingRuns(message: AssistantMessageLike | undefined): string[] {
  if (!message || !Array.isArray(message.content)) return [];
  const content = message.content as Array<{ type?: unknown; thinking?: unknown }>;
  const runs: string[] = [];
  for (let i = 0; i < content.length; i++) {
    if (content[i]?.type !== "thinking") continue;
    const blocks: string[] = [];
    for (; i < content.length && content[i]?.type === "thinking"; i++) {
      const text = content[i]!.thinking;
      if (typeof text === "string" && text.trim()) blocks.push(text.trim());
    }
    i--;
    if (blocks.length > 0) runs.push(blocks.join("\n\n"));
  }
  return runs;
}

export function toolKindName(name: string): string {
  return name.startsWith("mcp__") ? name.split("__")[1] || "mcp" : name;
}

interface Group {
  level: 0 | 1;
  members: GroupedTool[];
  carriers: object[];
  headerOwner: object | null;
}

const newGroup = (): Group => ({ level: 0, members: [], carriers: [], headerOwner: null });

let current: Group = newGroup();
const groupOf = new WeakMap<object, Group>();
const groupOfCarrier = new WeakMap<object, Group>();
const groupOfBoundary = new WeakMap<object, Group>();
let lateJoin = false;

/** A carrier message (thinking + tool calls, no text) joins the current group. */
export function noteCarrier(component: object): Group {
  let group = groupOfCarrier.get(component);
  if (!group) {
    group = current;
    groupOfCarrier.set(component, group);
    group.carriers.push(component);
    if (!group.headerOwner) group.headerOwner = component;
    lateJoin = true;
  }
  return group;
}

/** A component that was a carrier is no longer one (its text arrived, or it left the group). */
export function releaseCarrier(component: object): void {
  const group = groupOfCarrier.get(component);
  if (!group) return;
  groupOfCarrier.delete(component);
  const index = group.carriers.indexOf(component);
  if (index >= 0) group.carriers.splice(index, 1);
  if (group.headerOwner === component) {
    group.headerOwner = group.carriers[0] ?? group.members[0] ?? null;
    lateJoin = true;
  }
}

/** A user message or assistant text message rendered: later calls start here. */
export function noteBoundary(component: object, keepCarrier = false): void {
  if (!keepCarrier) releaseCarrier(component);
  let group = groupOfBoundary.get(component);
  if (!group) {
    group = newGroup();
    groupOfBoundary.set(component, group);
  }
  current = group;
}

/** Whether the group currently being rendered already has tools or thinking carriers. */
export function currentGroupHasEntries(): boolean {
  return current.members.length > 0 || current.carriers.length > 0;
}

function join(tool: GroupedTool): Group {
  const known = groupOf.get(tool);
  if (known) return known;
  const group = current;
  if (group.headerOwner !== null && group.headerOwner !== tool) lateJoin = true;
  if (tool.expanded) lateJoin = true;
  if (!group.headerOwner) group.headerOwner = tool;
  group.members.push(tool);
  groupOf.set(tool, group);
  if (tool.expanded) group.level = 1;
  return group;
}

export function takeLateJoin(): boolean {
  const late = lateJoin;
  lateJoin = false;
  return late;
}

export function planFor(tool: GroupedTool): ViewPlan {
  const group = join(tool);
  const header = group.headerOwner === tool ? (group.level === 0 ? "closed" : "open") : null;
  if (group.level === 0) return { header, line: false, full: false };
  return { header, line: !tool.expanded, full: tool.expanded };
}

export function planForCarrier(component: object): {
  header: "closed" | "open" | null;
  level: 0 | 1;
} {
  const group = noteCarrier(component);
  const header = group.headerOwner === component ? (group.level === 0 ? "closed" : "open") : null;
  return { header, level: group.level };
}

function findGroup(component: object): Group | undefined {
  return groupOf.get(component) ?? groupOfCarrier.get(component);
}

export function groupFor(component: object): readonly GroupedTool[] {
  return findGroup(component)?.members ?? [];
}

export function groupIsOpen(component: object): boolean {
  return findGroup(component)?.level === 1;
}

export function openGroup(component: object): void {
  const group = findGroup(component);
  if (group) group.level = 1;
}

export function closeGroup(component: object): GroupedTool[] {
  const group = findGroup(component);
  if (!group) return [];
  group.level = 0;
  return group.members.filter((member) => member.expanded);
}

export function noteSetExpanded(tool: object, expanded: boolean, fromPointer: boolean): void {
  const group = groupOf.get(tool);
  if (!group) return;
  if (expanded) group.level = 1;
  else if (!fromPointer) group.level = 0;
}

export function summaryFor(anchor: object): GroupSummary | undefined {
  const group = findGroup(anchor);
  if (!group) return undefined;
  const counts = new Map<string, number>();
  let durationMs = 0;
  let running: string | undefined;
  let failed = 0;
  for (const member of group.members) {
    const kind = toolKindName(member.toolName);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    if (member.isPartial && running === undefined) running = member.toolName;
    if (!member.isPartial && member.result?.isError === true) failed++;
    const duration = member.result?.durationMs;
    if (typeof duration === "number" && Number.isFinite(duration)) durationMs += duration;
  }
  const breakdown = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  let thoughts = 0;
  for (const carrier of group.carriers) {
    thoughts += thinkingRuns(
      (carrier as { lastMessage?: AssistantMessageLike }).lastMessage,
    ).length;
  }
  return { count: group.members.length, breakdown, thoughts, durationMs, running, failed };
}

/** Test seam: forget the current group. */
export function resetGroups(): void {
  current = newGroup();
  lateJoin = false;
}

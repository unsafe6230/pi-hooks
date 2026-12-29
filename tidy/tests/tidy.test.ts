import assert from "node:assert/strict";
import {
  classifyAssistant,
  closeGroup,
  groupIsOpen,
  noteBoundary,
  noteSetExpanded,
  openGroup,
  planFor,
  resetGroups,
  summaryFor,
  type GroupedTool,
} from "../src/groups.ts";
import { formatGroupLine, formatToolRows, summarizeArgs, summarizeResult } from "../src/lines.ts";
import type { ThemeLike } from "../src/theme.ts";

const theme: ThemeLike = {
  fg: (_color, text) => text,
  bold: (text) => text,
};

function tool(overrides: Partial<GroupedTool> = {}): GroupedTool {
  return {
    toolName: "bash",
    toolCallId: "call-1",
    args: { command: "pnpm test" },
    isPartial: false,
    expanded: false,
    result: {
      isError: false,
      durationMs: 1200,
      content: [{ type: "text", text: "ok\n42 passing" }],
    },
    setExpanded(expanded) {
      this.expanded = expanded;
    },
    ...overrides,
  };
}

// classifyAssistant: text boundary vs tool-call carrier vs unknown/plain.
assert.equal(classifyAssistant(undefined), "plain");
assert.equal(classifyAssistant({ content: [{ type: "text", text: "hello" }] }), "boundary");
assert.equal(classifyAssistant({ content: [{ type: "toolCall", id: "1" }] }), "carrier");
assert.equal(classifyAssistant({ content: [{ type: "thinking", thinking: "hmm" }] }), "carrier");

// Summaries and rows.
assert.equal(
  summarizeArgs({ command: "cd /very/long/project && pnpm test" }),
  "cd …/project && pnpm test",
);
assert.equal(
  summarizeResult("bash", { isError: false, content: [{ type: "text", text: "ok\n42 passing" }] }),
  "2 lines",
);
assert.equal(
  summarizeResult("bash", {
    isError: true,
    content: [{ type: "text", text: "Command exited with code 2" }],
  }),
  "exit 2",
);
assert.match(formatToolRows(tool(), theme)[0]!, /bash/);
assert.match(
  formatGroupLine(
    {
      count: 2,
      breakdown: [
        { name: "bash", count: 1 },
        { name: "read", count: 1 },
      ],
      durationMs: 1200,
      thoughts: 1,
      failed: 0,
    },
    theme,
  ),
  /^▸ 2 calls/,
);

// Folding state machine: folded -> open rows -> expanded output.
resetGroups();
const boundary = {};
const first = tool();
const second = tool({ toolName: "read", toolCallId: "call-2", args: { path: "src/index.ts" } });
noteBoundary(boundary);
assert.deepEqual(planFor(first), { header: "closed", line: false, full: false });
assert.deepEqual(planFor(second), { header: null, line: false, full: false });
assert.equal(summaryFor(first)?.count, 2);
assert.equal(summaryFor(first)?.breakdown[0]?.name, "bash");

openGroup(first);
assert.deepEqual(planFor(first), { header: "open", line: true, full: false });
assert.deepEqual(planFor(second), { header: null, line: true, full: false });

first.setExpanded(true);
assert.deepEqual(planFor(first), { header: "open", line: false, full: true });
noteSetExpanded(first, true, false);
assert.equal(groupIsOpen(first), true);

// Closing the group collapses expanded members.
const expanded = closeGroup(first);
assert.deepEqual(expanded, [first]);
assert.equal(groupIsOpen(first), false);
assert.deepEqual(planFor(first), { header: "closed", line: false, full: false });

// ctrl+o collapse-all folds a whole group.
resetGroups();
noteBoundary({});
const only = tool();
assert.equal(planFor(only).header, "closed");
only.setExpanded(true);
noteSetExpanded(only, true, false);
assert.equal(groupIsOpen(only), true);
noteSetExpanded(only, false, false);
assert.equal(groupIsOpen(only), false);

console.log("tidy tests passed");

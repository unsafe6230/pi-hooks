import assert from "node:assert/strict";
import test from "node:test";
import { appendText, mapText } from "../src/utils/message-content.ts";
import {
  countMessageTokens,
  countTokens,
  countTokensBatch,
  extractMessageText,
} from "../src/utils/tokens.ts";

test("countTokens estimates from text length", () => {
  assert.equal(countTokens(""), 0);
  assert.equal(countTokens("abcd"), 1);
  assert.equal(countTokens("abcde"), 1);
  assert.equal(countTokens("abcdefgh"), 2);
  assert.equal(countTokensBatch([]), 0);
  assert.equal(countTokensBatch(["abcd", "efgh"]), 2);
});

test("extractMessageText handles strings, content arrays, and tool calls", () => {
  assert.equal(extractMessageText({ role: "user" }), "");
  assert.equal(extractMessageText({ role: "user", content: "hello" }), "hello");
  assert.equal(
    extractMessageText({
      role: "assistant",
      content: [
        { type: "text", text: "hi" },
        { type: "toolCall", name: "read", arguments: { path: "a" } },
      ],
    }),
    'hi read {"path":"a"}',
  );
  assert.equal(countMessageTokens({ role: "user", content: "abcdefgh" }), 2);
});

test("appendText is idempotent and preserves content shape", () => {
  const stringMessage = { role: "user", content: "base" };
  const appendedString = appendText(stringMessage as never, " more", "m");
  assert.deepEqual(appendedString, {
    role: "user",
    content: [{ type: "text", text: "base more" }],
  });
  assert.equal(appendText(appendedString as never, " more", "m"), appendedString);

  const arrayMessage = { role: "user", content: [{ type: "text", text: "base" }] };
  assert.deepEqual(appendText(arrayMessage as never, " more"), {
    role: "user",
    content: [{ type: "text", text: "base more" }],
  });
});

test("mapText transforms text parts and returns original when unchanged", () => {
  const message = { role: "user", content: [{ type: "text", text: "abc" }] };
  const same = mapText(message as never, (text) => text) as typeof message;
  assert.equal(same.content[0].text, "abc");
  const mapped = mapText(message as never, (text) => text.toUpperCase()) as typeof message;
  assert.equal(mapped.content[0].text, "ABC");
});

const extensions = [
  "../dcp/src/index.ts",
  "../permission/permission.ts",
  "../ralph-loop/ralph-loop.ts",
  "../repeat/repeat.ts",
  "../tidy/src/index.ts",
  "../token-rate/token-rate.ts",
];

for (const extension of extensions) {
  await import(extension);
  console.log(`smoke import ok: ${extension}`);
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("SIGKILL mid-Tirion, restart resumes and finishes without repeating finished work", () => {
  const dir = mkdtempSync(join(tmpdir(), "nc-kill-"));
  const j = join(dir, "j.jsonl");
  const run = (mode: string, calls: string) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "child.ts"), j, calls, mode], { encoding: "utf8" });

  const c1 = join(dir, "c1.txt");
  const r1 = run("kill", c1);
  assert.equal(r1.signal, "SIGKILL");
  const calls1 = readFileSync(c1, "utf8").trim().split("\n");
  assert.deepEqual(calls1, ["prepare:night-crew/k1", "prepare:night-crew/k1", "tirion"]);

  const c2 = join(dir, "c2.txt");
  const r2 = run("ok", c2);
  assert.equal(r2.status, 0, r2.stderr);
  const calls2 = readFileSync(c2, "utf8").trim().split("\n");
  // fixer_branch was already journaled: its prepare is NOT repeated. Only patch onward runs.
  assert.deepEqual(calls2.slice(0, 3), ["prepare:night-crew/k1", "tirion", "commit"]);
  assert.ok(calls2.includes("publish"));
  assert.match(calls2.at(-1)!, /^status:succeeded:replayed=1$/);

  const c3 = join(dir, "c3.txt");
  run("ok", c3);
  assert.equal(readFileSync(c3, "utf8").trim().split("\n").filter((x) => !x.startsWith("status")).length, 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileOmegaDurableTaskJournalStore } from "@future-agi/omega-core";
import { processIssue, isDone } from "../src/crew.ts";
import { buildMorningReport } from "../src/report.ts";
import { isSafeIssue } from "../src/sonar.ts";
import type { Issue, Ports } from "../src/types.ts";

const issue = (key: string, over: Partial<Issue> = {}): Issue => ({
  key, rule: "js:S1481", severity: "MINOR", type: "CODE_SMELL", file: "src/a.ts", line: 3, message: "Remove unused variable", effortMin: 5, ...over
});
const quiet = { write() {} } as any;

function fakePorts(calls: string[], opts: { testsOk?: boolean; crashOnFix?: () => boolean } = {}): Ports {
  return {
    sonar: { fetchIssues: async () => [] },
    git: {
      prepare: async (b) => void calls.push(`prepare:${b}`),
      commitAll: async () => (calls.push("commit"), { changed: true, files: ["src/a.ts"], note: "committed" }),
      publish: async (b) => (calls.push(`publish:${b}`), `https://github.com/x/y/pull/1`),
      discard: async (b) => void calls.push(`discard:${b}`)
    },
    fixer: {
      fix: async () => {
        calls.push("tirion");
        if (opts.crashOnFix?.()) throw new Error("__CRASH__");
        return { ok: true, note: "ok" };
      }
    },
    checks: {
      tests: async () => (calls.push("tests"), { ok: opts.testsOk ?? true, summary: "tests" }),
      scan: async () => (calls.push("scan"), { ok: true, summary: "gate ok" })
    }
  };
}

const newJournal = () => new FileOmegaDurableTaskJournalStore(join(mkdtempSync(join(tmpdir(), "nc-")), "j.jsonl"));

test("happy path opens a PR and marks the issue done", async () => {
  const j = newJournal(); const calls: string[] = [];
  const r = await processIssue(fakePorts(calls), j, issue("A1"), quiet);
  assert.equal(r.status, "succeeded");
  assert.ok(calls.some((c) => c.startsWith("publish:")));
  assert.equal(await isDone(j, issue("A1")), true);
});

test("red tests: fix is discarded, never published", async () => {
  const j = newJournal(); const calls: string[] = [];
  await processIssue(fakePorts(calls, { testsOk: false }), j, issue("B1"), quiet);
  assert.ok(!calls.some((c) => c.startsWith("publish:")));
  assert.ok(calls.some((c) => c.startsWith("discard:")));
});

test("morning report lists PRs and rejections", async () => {
  const j = newJournal();
  await processIssue(fakePorts([]), j, issue("D1"), quiet);
  await processIssue(fakePorts([], { testsOk: false }), j, issue("D2"), quiet);
  const md = await buildMorningReport(j, { startedAt: new Date(Date.now() - 3.6e6).toISOString(), restarts: 1, sweeps: 2, lastHeartbeat: "" });
  assert.match(md, /PRs ready for your review: \*\*1\*\*/);
  assert.match(md, /Fixes the crew rejected itself: \*\*1\*\*/);
  assert.match(md, /tests failed/);
});

test("scout keeps only safe issues", () => {
  assert.equal(isSafeIssue(issue("s1")), true);
  assert.equal(isSafeIssue(issue("s2", { type: "VULNERABILITY" })), false);
  assert.equal(isSafeIssue(issue("s3", { severity: "BLOCKER" })), false);
  assert.equal(isSafeIssue(issue("s4", { effortMin: 120 })), false);
});

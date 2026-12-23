// Helper process for the pull-the-plug test. Not a test itself.
import { FileOmegaDurableTaskJournalStore } from "@future-agi/omega-core";
import { processIssue } from "../src/crew.ts";
import type { Ports } from "../src/types.ts";
import { appendFileSync } from "node:fs";

const [journalFile, callsFile, mode] = process.argv.slice(2);
const rec = (c: string) => appendFileSync(callsFile, c + "\n");
const ports: Ports = {
  sonar: { fetchIssues: async () => [] },
  git: {
    prepare: async (b) => rec(`prepare:${b}`),
    commitAll: async () => (rec("commit"), { changed: true, files: ["a.ts"], note: "ok" }),
    publish: async () => (rec("publish"), "https://github.com/x/y/pull/9"),
    discard: async () => rec("discard")
  },
  fixer: {
    fix: async () => {
      rec("tirion");
      if (mode === "kill") process.kill(process.pid, "SIGKILL"); // pull the plug mid-job
      return { ok: true, note: "ok" };
    }
  },
  checks: { tests: async () => (rec("tests"), { ok: true, summary: "" }), scan: async () => (rec("scan"), { ok: true, summary: "" }) }
};
const issue = { key: "K1", rule: "r", severity: "MINOR", type: "CODE_SMELL", file: "a.ts", message: "m" };
const r = await processIssue(ports, new FileOmegaDurableTaskJournalStore(journalFile), issue, { write() {} } as any);
rec(`status:${r.status}:replayed=${r.counts.replayed}`);

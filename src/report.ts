import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { OmegaDurableTaskJournalStore } from "@future-agi/omega-core";
import { TASK_ID } from "./crew.ts";
import type { RunState } from "./state.ts";

/** The Morning Report: everything a human needs in 60 seconds, built only from the journal. */
export async function buildMorningReport(journal: OmegaDurableTaskJournalStore, run: RunState, now = new Date()): Promise<string> {
  const decided = await journal.list({ taskId: TASK_ID, stepId: "reviewer_decide", status: "succeeded" });
  const patches = await journal.list({ taskId: TASK_ID, stepId: "fixer_patch", status: "succeeded" });
  const patchBy = new Map(patches.map((p) => [p.epochId, p.result as any]));
  const rows = decided.map((d) => ({ epoch: d.epochId.replace(/^issue-/, ""), r: d.result as any }));
  const prs = rows.filter((x) => x.r.outcome === "pr");
  const dropped = rows.filter((x) => x.r.outcome !== "pr");
  const hours = ((+now - +new Date(run.startedAt)) / 3_600_000).toFixed(1);

  const lines: string[] = [
    `# Night Crew morning report`,
    ``,
    `Generated ${now.toISOString()} | window ${hours}h since ${run.startedAt}`,
    ``,
    `## At a glance`,
    `- Issues handled: **${rows.length}**`,
    `- PRs ready for your review: **${prs.length}**`,
    `- Fixes the crew rejected itself: **${dropped.length}**`,
    `- Sweeps: ${run.sweeps} | Restarts survived (resumed from journal): ${run.restarts}`,
    ``,
    `## Review these first (checked: tests + Sonar scan passed)`
  ];
  if (!prs.length) lines.push(`_Nothing passed verification tonight._`);
  for (const x of prs) lines.push(`- \`${x.epoch}\` ${x.r.url} (${(x.r.files as string[]).join(", ")})`);
  lines.push(``, `## Rejected by the Reviewer (nothing merged, branch deleted)`);
  if (!dropped.length) lines.push(`_None._`);
  for (const x of dropped) {
    const touched = (patchBy.get(`issue-${x.epoch}`)?.files ?? []) as string[];
    lines.push(`- \`${x.epoch}\` ${x.r.reason}${touched.length ? ` (tried: ${touched.join(", ")})` : ""}`);
  }
  lines.push(``, `_Every PR still needs a human merge. The crew never pushes to the base branch._`, ``);
  return lines.join("\n");
}

export function writeReport(dir: string, md: string): string {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, "morning-report.md");
  writeFileSync(f, md);
  return f;
}

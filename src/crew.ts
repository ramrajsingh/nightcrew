import {
  runOmegaDurableTaskEpoch,
  type OmegaDurableTaskJournalStore,
  type OmegaDurableTaskStepDefinition,
  type OmegaDurableTaskStepHandlerContext
} from "@future-agi/omega-core";
import type { Issue, Ports } from "./types.ts";
import type { RunLog } from "./log.ts";

export const TASK_ID = "tech-debt-night-crew";

/** Short, stable epoch id per issue so a restart finds the same journal records. */
export const epochFor = (issue: Issue) => `issue-${issue.key}`;
export const branchFor = (issue: Issue) => `night-crew/${issue.key.toLowerCase().replace(/[^a-z0-9]/g, "")}`;

type StepOutcome = { result: any };

/**
 * One issue = one durable epoch with four journaled steps, each owned by a role:
 *   fixer:branch -> fixer:patch (Tirion) -> reviewer:verify -> reviewer:decide
 * A step that already succeeded is replayed from the journal, never re-run.
 * Domain failures (tests red, Tirion failed) are returned as results, not thrown,
 * so a bad fix is a recorded outcome rather than an endless retry.
 */
export async function processIssue(
  ports: Ports,
  journal: OmegaDurableTaskJournalStore,
  issue: Issue,
  log: RunLog
) {
  const epochId = epochFor(issue);
  const branch = branchFor(issue);
  const input = { issue: issue.key, branch }; // must be identical across restarts

  const orphaned = (await journal.list({ taskId: TASK_ID, epochId, status: "started" })).map((r) => r.stepId);
  if (orphaned.length) log.write("crew", `${issue.key}: resuming after interruption at ${orphaned.join(",")}`);

  const steps: OmegaDurableTaskStepDefinition[] = [
    {
      stepId: "fixer_branch",
      stepKind: "activity",
      input,
      handler: async () => {
        log.write("fixer", `${issue.key}: branch ${branch} (${issue.rule} @ ${issue.file})`);
        await ports.git.prepare(branch);
        return { result: { branch } } satisfies StepOutcome;
      }
    },
    {
      stepId: "fixer_patch",
      stepKind: "activity",
      input,
      handler: async () => {
        await ports.git.prepare(branch); // idempotent reset in case a previous attempt died mid-edit
        log.write("fixer", `${issue.key}: asking Tirion to fix: ${issue.message}`);
        const fix = await ports.fixer.fix(issue).catch((e) => ({ ok: false, note: String(e) }));
        if (!fix.ok) return { result: { changed: false, files: [], note: `tirion failed: ${fix.note}` } };
        const commit = await ports.git.commitAll(`fix(${issue.rule}): ${issue.message}\n\nSonarQube issue ${issue.key}`);
        log.write("fixer", `${issue.key}: ${commit.changed ? `changed ${commit.files.join(", ")}` : "no change"}`);
        return { result: { changed: commit.changed, files: commit.files, note: commit.note } };
      }
    },
    {
      stepId: "reviewer_verify",
      stepKind: "activity",
      input,
      handler: async (ctx: OmegaDurableTaskStepHandlerContext) => {
        const patch = ctx.priorResults["fixer_patch"] as any;
        if (!patch?.changed) return { result: { ok: false, reason: patch?.note ?? "no change" } };
        const tests = await ports.checks.tests();
        if (!tests.ok) return { result: { ok: false, reason: `tests failed: ${tests.summary}` } };
        const scan = await ports.checks.scan();
        if (!scan.ok) return { result: { ok: false, reason: `quality gate/scan failed: ${scan.summary}` } };
        log.write("reviewer", `${issue.key}: tests green; ${scan.summary}`);
        return { result: { ok: true, reason: "tests and scan passed" } };
      }
    },
    {
      stepId: "reviewer_decide",
      stepKind: "activity",
      input,
      handler: async (ctx: OmegaDurableTaskStepHandlerContext) => {
        const v = ctx.priorResults["reviewer_verify"] as any;
        const p = ctx.priorResults["fixer_patch"] as any;
        if (v?.ok) {
          const url = await ports.git.publish(
            branch,
            `Fix ${issue.rule}: ${issue.message}`.slice(0, 120),
            `Automated overnight fix for SonarQube issue \`${issue.key}\` (${issue.rule}, ${issue.severity}).\n\nFiles: ${p.files.join(", ")}\n\nVerified: ${v.reason}.\nNeeds human review before merge.`
          );
          log.write("reviewer", `${issue.key}: PR opened ${url}`);
          return { result: { outcome: "pr", url, files: p.files } };
        }
        await ports.git.discard(branch);
        log.write("reviewer", `${issue.key}: discarded (${String(v?.reason).slice(0, 120)})`);
        return { result: { outcome: "discarded", reason: String(v?.reason ?? "unknown") } };
      }
    }
  ].map((s) => s as unknown as OmegaDurableTaskStepDefinition);

  return runOmegaDurableTaskEpoch({
    taskId: TASK_ID,
    epochId,
    steps,
    journal,
    claimLeaseMs: 60_000,
    takeOverStepIds: orphaned // single driver guaranteed by the pid lock, so orphaned claims are ours to take
  });
}

/** Has this issue already reached a final decision? */
export async function isDone(journal: OmegaDurableTaskJournalStore, issue: Issue): Promise<boolean> {
  const rec = await journal.list({ taskId: TASK_ID, epochId: epochFor(issue), stepId: "reviewer_decide", status: "succeeded" });
  return rec.length > 0;
}

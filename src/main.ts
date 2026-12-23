import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FileOmegaDurableTaskJournalStore } from "@future-agi/omega-core";
import { loadConfig } from "./config.ts";
import { createRealPorts } from "./adapters.ts";
import { processIssue, isDone } from "./crew.ts";
import { RunLog } from "./log.ts";
import { buildMorningReport, writeReport } from "./report.ts";
import type { Issue } from "./types.ts";
import { loadRunState, saveRunState } from "./state.ts";

function acquireLock(dir: string): void {
  const f = join(dir, "night-crew.pid");
  if (existsSync(f)) {
    const pid = Number(readFileSync(f, "utf8"));
    try {
      process.kill(pid, 0);
      throw new Error(`another Night Crew is running (pid ${pid})`);
    } catch (e: any) {
      if (e.code !== "ESRCH") throw e; // ESRCH = stale lock from a killed run
    }
  }
  writeFileSync(f, String(process.pid));
  process.on("exit", () => existsSync(f) && unlinkSync(f));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const cfg = loadConfig();
  mkdirSync(cfg.stateDir, { recursive: true });
  const log = new RunLog(cfg.logDir);
  const journal = new FileOmegaDurableTaskJournalStore(join(cfg.stateDir, "journal.jsonl"));
  const run = loadRunState(cfg.stateDir);

  if (process.argv.includes("--report-only")) {
    const f = writeReport(cfg.reportDir, await buildMorningReport(journal, run));
    log.write("report", `wrote ${f}`);
    return;
  }

  acquireLock(cfg.stateDir);
  const ports = createRealPorts(cfg);
  const deadline = +new Date(run.startedAt) + cfg.nightHours * 3_600_000;
  log.write("crew", run.restarts === 0 ? `night shift started, window ${cfg.nightHours}h` : `RESUMED (restart #${run.restarts}) from journal, window ends ${new Date(deadline).toISOString()}`);

  const beat = setInterval(() => {
    run.lastHeartbeat = new Date().toISOString();
    saveRunState(cfg.stateDir, run);
    log.write("crew", `heartbeat sweeps=${run.sweeps} up=${((Date.now() - +new Date(run.startedAt)) / 3_600_000).toFixed(2)}h`);
  }, 60_000);

  while (Date.now() < deadline) {
    run.sweeps += 1;
    saveRunState(cfg.stateDir, run);
    let issues: Issue[];
    try {
      issues = await ports.sonar.fetchIssues(cfg.maxIssuesPerSweep);
    } catch (e) {
      log.write("scout", `sonar fetch failed, will retry next sweep: ${e}`);
      issues = [];
    }
    const todo = [];
    for (const i of issues) if (!(await isDone(journal, i))) todo.push(i);
    log.write("scout", `sweep ${run.sweeps}: ${issues.length} safe issues, ${todo.length} not yet handled`);
    for (const issue of todo) {
      if (Date.now() >= deadline) break;
      const receipt = await processIssue(ports, journal, issue, log);
      log.write("crew", `${issue.key}: ${receipt.summary} (replayed ${receipt.counts.replayed}/${receipt.counts.total})`);
    }
    writeReport(cfg.reportDir, await buildMorningReport(journal, run));
    await sleep(cfg.sweepPauseMin * 60_000);
  }

  clearInterval(beat);
  const f = writeReport(cfg.reportDir, await buildMorningReport(journal, run));
  log.write("report", `night shift over, morning report at ${f}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

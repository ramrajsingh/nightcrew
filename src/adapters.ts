import { sh, quote } from "./shell.ts";
import type { Config } from "./config.ts";
import { createSonarScout } from "./sonar.ts";
import type { Issue, Ports } from "./types.ts";

export function buildPrompt(i: Issue): string {
  return [
    `Fix exactly one SonarQube issue and nothing else.`,
    `Rule: ${i.rule} (${i.severity} ${i.type})`,
    `File: ${i.file}${i.line ? `:${i.line}` : ""}`,
    `Problem: ${i.message}`,
    `Constraints: smallest possible change, keep behaviour identical, do not touch other files unless required, keep tests passing, do not add dependencies.`
  ].join("\n");
}

/** Real adapters: git + gh CLI, the Tirion CLI, and the project's own test/scan commands. */
export function createRealPorts(cfg: Config): Ports {
  const cwd = cfg.repoDir;
  const must = async (cmd: string) => {
    const r = await sh(cmd, cwd);
    if (r.code !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
    return r.stdout;
  };
  return {
    sonar: createSonarScout(cfg),
    git: {
      async prepare(branch) {
        await sh("git merge --abort || true; git reset --hard; git clean -fd", cwd);
        await must(`git checkout ${quote(cfg.baseBranch)}`);
        await sh(`git pull --ff-only origin ${quote(cfg.baseBranch)}`, cwd);
        await must(`git checkout -B ${quote(branch)}`);
      },
      async commitAll(message) {
        await must("git add -A");
        const files = (await must("git diff --cached --name-only")).split("\n").filter(Boolean);
        if (files.length === 0) return { changed: false, files: [], note: "no diff" };
        await must(`git commit -m ${quote(message)}`);
        return { changed: true, files, note: "committed" };
      },
      async publish(branch, title, body) {
        if (cfg.dryRun) return `dry-run:${branch}`;
        await must(`git push -u origin ${quote(branch)} --force-with-lease`);
        const out = await must(
          `gh pr create --repo ${quote(cfg.githubRepo)} --base ${quote(cfg.baseBranch)} --head ${quote(branch)} --title ${quote(title)} --body ${quote(body)}`
        );
        return out.trim().split("\n").pop() ?? "";
      },
      async discard(branch) {
        await sh(`git reset --hard; git checkout ${quote(cfg.baseBranch)}; git branch -D ${quote(branch)}`, cwd);
      }
    },
    fixer: {
      async fix(issue) {
        const cmd = cfg.tirionCmd.replace("{prompt}", quote(buildPrompt(issue)));
        const r = await sh(cmd, cwd, cfg.fixerTimeoutMin * 60_000);
        if (r.timedOut) return { ok: false, note: "tirion timed out" };
        return { ok: r.code === 0, note: (r.stdout || r.stderr).slice(-300) };
      }
    },
    checks: {
      async tests() {
        const r = await sh(cfg.testCmd, cwd);
        return { ok: r.code === 0, summary: (r.stdout + r.stderr).slice(-300) };
      },
      async scan() {
        if (!cfg.scanCmd) return { ok: true, summary: "scan skipped (SCAN_CMD empty; CI quality gate runs on the PR)" };
        const r = await sh(cfg.scanCmd, cwd, 15 * 60_000);
        return { ok: r.code === 0, summary: (r.stdout + r.stderr).slice(-300) };
      }
    }
  };
}

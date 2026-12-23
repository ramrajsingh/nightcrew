import type { Config } from "./config.ts";
import type { Issue } from "./types.ts";

const MAX_EFFORT_MIN = 20;

/** Pure filter: only small, low-risk issues are worth an unattended attempt. */
export function isSafeIssue(i: Issue): boolean {
  if (i.type === "VULNERABILITY" || i.type === "SECURITY_HOTSPOT") return false;
  if (i.severity === "BLOCKER") return false;
  if (i.effortMin !== undefined && i.effortMin > MAX_EFFORT_MIN) return false;
  return true;
}

function parseEffort(e?: string): number | undefined {
  if (!e) return undefined;
  const h = /(\d+)h/.exec(e)?.[1];
  const m = /(\d+)min/.exec(e)?.[1];
  return (h ? Number(h) * 60 : 0) + (m ? Number(m) : 0);
}

/** Scout: reads open issues from SonarQube Cloud and keeps the safe ones. */
export function createSonarScout(cfg: Config) {
  return {
    async fetchIssues(limit: number): Promise<Issue[]> {
      const params = new URLSearchParams({
        componentKeys: cfg.projectKey,
        resolved: "false",
        types: "CODE_SMELL,BUG",
        ps: String(Math.min(500, limit * 5)),
        s: "SEVERITY",
        asc: "false"
      });
      const res = await fetch(`${cfg.sonarHost}/api/issues/search?${params}`, {
        headers: { Authorization: `Bearer ${cfg.sonarToken}` }
      });
      if (!res.ok) throw new Error(`SonarQube API ${res.status}`);
      const body = (await res.json()) as { issues: any[] };
      const issues: Issue[] = body.issues.map((x) => ({
        key: x.key,
        rule: x.rule,
        severity: x.severity,
        type: x.type,
        file: String(x.component).split(":").slice(1).join(":"),
        line: x.line,
        message: x.message,
        effortMin: parseEffort(x.effort)
      }));
      return issues.filter(isSafeIssue).slice(0, limit);
    }
  };
}

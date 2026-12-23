import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface RunState {
  startedAt: string;
  restarts: number;
  sweeps: number;
  lastHeartbeat: string;
}

export function loadRunState(dir: string): RunState {
  mkdirSync(dir, { recursive: true });
  const f = join(dir, "run.json");
  const now = new Date().toISOString();
  if (!existsSync(f)) {
    const s: RunState = { startedAt: now, restarts: 0, sweeps: 0, lastHeartbeat: now };
    writeFileSync(f, JSON.stringify(s, null, 2));
    return s;
  }
  const s = JSON.parse(readFileSync(f, "utf8")) as RunState;
  s.restarts += 1; // every load after the first is a resume
  writeFileSync(f, JSON.stringify(s, null, 2));
  return s;
}

export function saveRunState(dir: string, s: RunState): void {
  writeFileSync(join(dir, "run.json"), JSON.stringify(s, null, 2));
}

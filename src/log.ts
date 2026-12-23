import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/** Append-only, human-readable run log. This is the "6 hours unattended" evidence. */
export class RunLog {
  readonly file: string;
  constructor(dir: string, name = "night-crew.log") {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, name);
  }
  write(role: string, msg: string): void {
    const line = `${new Date().toISOString()} [${role.padEnd(8)}] ${msg}\n`;
    appendFileSync(this.file, line);
    process.stdout.write(line);
  }
}

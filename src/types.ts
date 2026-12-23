export interface Issue {
  key: string;
  rule: string;
  severity: string;
  type: string;
  file: string;
  line?: number;
  message: string;
  effortMin?: number;
}

export interface PatchResult {
  changed: boolean;
  files: string[];
  note: string;
}

export interface CheckResult {
  ok: boolean;
  summary: string;
}

/** Everything the crew touches in the outside world, so tests can swap it out. */
export interface Ports {
  sonar: { fetchIssues(limit: number): Promise<Issue[]> };
  git: {
    prepare(branch: string): Promise<void>;
    commitAll(message: string): Promise<PatchResult>;
    publish(branch: string, title: string, body: string): Promise<string>;
    discard(branch: string): Promise<void>;
  };
  fixer: { fix(issue: Issue): Promise<{ ok: boolean; note: string }> };
  checks: { tests(): Promise<CheckResult>; scan(): Promise<CheckResult> };
}

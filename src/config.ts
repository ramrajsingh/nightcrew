export interface Config {
  sonarToken: string;
  sonarHost: string;
  projectKey: string;
  repoDir: string;
  baseBranch: string;
  githubRepo: string;
  testCmd: string;
  scanCmd: string;
  tirionCmd: string;
  nightHours: number;
  maxIssuesPerSweep: number;
  sweepPauseMin: number;
  fixerTimeoutMin: number;
  stateDir: string;
  logDir: string;
  reportDir: string;
  dryRun: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const num = (k: string, d: number) => (env[k] ? Number(env[k]) : d);
  return {
    sonarToken: env.SONAR_TOKEN ?? "",
    sonarHost: (env.SONAR_HOST ?? "https://sonarcloud.io").replace(/\/$/, ""),
    projectKey: env.SONAR_PROJECT_KEY ?? "",
    repoDir: env.REPO_DIR ?? "./workdir/target",
    baseBranch: env.BASE_BRANCH ?? "main",
    githubRepo: env.GITHUB_REPO ?? "",
    testCmd: env.TEST_CMD ?? "npm test",
    scanCmd: env.SCAN_CMD ?? "",
    tirionCmd: env.TIRION_CMD ?? "tirion run {prompt}",
    nightHours: num("NIGHT_HOURS", 8),
    maxIssuesPerSweep: num("MAX_ISSUES_PER_SWEEP", 10),
    sweepPauseMin: num("SWEEP_PAUSE_MIN", 15),
    fixerTimeoutMin: num("FIXER_TIMEOUT_MIN", 20),
    stateDir: env.STATE_DIR ?? "./state",
    logDir: env.LOG_DIR ?? "./logs",
    reportDir: env.REPORT_DIR ?? "./reports",
    dryRun: env.DRY_RUN === "1"
  };
}

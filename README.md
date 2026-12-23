# Tech Debt Night Crew

Three AI agents that pay down your SonarQube backlog while you sleep, and leave a **Morning Report** with only the fixes that survived review.

Built with **Tirion** (Sonar's coding agent), run on **Omega** (Future AGI's agent framework), quality-gated by **SonarQube Cloud**.
Made for the WeMakeDevs *Night Shift* hackathon.

## The crew

| Role | Job | Tools |
|---|---|---|
| **Scout** | Reads open issues from SonarQube Cloud, keeps only small, low-risk ones (no vulnerabilities, no blockers, effort <= 20 min), skips anything already decided | SonarQube Web API |
| **Fixer** | Creates a branch, asks **Tirion** to fix exactly one issue with minimal change, commits | Tirion CLI, git |
| **Reviewer** | Runs the test suite and a Sonar scan with `sonar.qualitygate.wait=true`. Green: opens a PR. Anything else: deletes the branch and records why | your test cmd, scanner, `gh` |

Each issue is one **Omega durable-task epoch** with four journaled steps:
`fixer_branch -> fixer_patch -> reviewer_verify -> reviewer_decide`.

## Why it survives the night (pull-the-plug)

- Every step is journaled to `state/journal.jsonl` (Omega `FileOmegaDurableTaskJournalStore`) under a stable idempotency key.
- On restart, steps that already succeeded are **replayed from the journal, not re-run**. Tirion is never asked twice for the same fix, and a PR is never opened twice.
- A step that was in flight when the process died is detected from its `started` journal record and taken over; its idempotent first action is a clean branch reset.
- The 6-hour window is anchored to `state/run.json`, so a restart continues the same night instead of starting a new one.
- Domain failures (Tirion error, red tests, failed gate) are *recorded outcomes*, never retry loops.

`test/kill.test.ts` proves this with a real `SIGKILL` of a child process mid-Tirion-call, then a restart.

## Run it

Requirements: Node >= 22.18, git, `gh` (authenticated), Tirion installed, a SonarQube Cloud project (free for public repos).

```bash
npm install
cp .env.example .env     # fill in SONAR_TOKEN, SONAR_PROJECT_KEY, GITHUB_REPO, TIRION_CMD
git clone https://github.com/ramrajsingh/a2a-inspector workdir/target   # your fork; never employer code
set -a; . ./.env; set +a
npm start                # runs for NIGHT_HOURS (default 8), logs to logs/night-crew.log
```

Morning: open `reports/morning-report.md` (also regenerated each sweep; `npm run report` rebuilds it from the journal).

`DRY_RUN=1` does everything except `git push` / PR creation.

### The pull-the-plug test

```bash
npm start &            # let it work on an issue
kill -9 %1             # pull the plug mid-job
npm start              # log shows "RESUMED (restart #1)" and finished steps are replayed
```

### Configuration

See `.env.example`. `TIRION_CMD` is a template where `{prompt}` is replaced by the shell-quoted task. **Adjust it to Tirion's real non-interactive invocation.**

## Target repo

The default target is a fork of [a2aproject/a2a-inspector](https://github.com/a2aproject/a2a-inspector) (Apache-2.0): a Go backend with an embedded TypeScript UI, about 19k lines of Go and 16k lines of UI code, with 47 test files. That is a large Sonar backlog plus real Go and Vitest suites for the Reviewer to run. PRs go to the fork, never to upstream.

Toolchain needed on the machine: Go (see `go.mod`), Node 24, and network access to the Go module proxy and npm.

For Sonar on the fork, either enable **Automatic Analysis** in SonarQube Cloud (nothing to commit; the Reviewer then relies on the tests, and the issue list refreshes after merges), or set `SCAN_CMD` to a `sonar-scanner` run with `-Dsonar.qualitygate.wait=true`.

## Verification

```bash
npm run typecheck && npm test
```

## AI tools used

Tirion is the main coding tool. List any others here before submitting.

## Safety

- Never pushes to the base branch; opens PRs only. A human merges.
- Skips vulnerabilities and blocker-severity issues.
- Fixes that fail tests or the Sonar gate are discarded.

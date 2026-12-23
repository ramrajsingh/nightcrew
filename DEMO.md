# 3-minute demo script

1. (0:00-0:30) Show Tirion building the project (screen-record a Tirion session creating/extending `src/crew.ts`). Show the SonarQube Cloud project with a passing quality gate on main.
2. (0:30-1:15) `npm start` against the target repo. Show the log: Scout picks issues, Fixer asks Tirion, Reviewer runs tests + scan.
3. (1:15-2:00) Pull the plug: `kill -9`, restart. Point at "RESUMED" and "replayed N/4" in the log. Show no duplicate Tirion call.
4. (2:00-2:40) Show the 6h+ log excerpt (heartbeats) and `reports/morning-report.md` with real PR links.
5. (2:40-3:00) Open one PR: green checks, Sonar gate passed.

Submission checklist: public repo created *during* the hackathon, README, SonarQube link, >=6h run log (`runs/night-crew.log`), video, feedback form, X + LinkedIn posts tagging Sonar, Future AGI, WeMakeDevs, star the Omega repo.

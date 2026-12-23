# Verification: User Authentication and Roles

Measured evidence for the success criteria that no gating test proves. Everything else is proven by automated tests named with their AC and SC codes.

## SC-001: register and log in by hand

Target: under 1 minute with two requests, using a command-line HTTP client and the README.

On 2026-12-23, [quickstart.md](quickstart.md) and the README's log-in example were followed step by step in Windows PowerShell 5.1 on an empty database. Every step gave the documented result, and the two requests took less than half a second together. The API's settings came from the shell's environment instead of `apps/api/.env`.

## SC-009: login under load

Target: with 50 users logging in at the same time against one API instance, 95% of logins complete in under 1 second.

Measured with `pnpm --filter @stagepass/api test:perf` on 2026-12-23: 5 rounds of 50 concurrent logins in a run, 3 runs.

| Run | p95 of the first round | p95 of the other rounds | Slowest login | Result |
| --- | ---------------------- | ----------------------- | ------------- | ------ |
| 1   | 893 ms                 | 679 to 761 ms           | 909 ms        | ✅     |
| 2   | 747 ms                 | 649 to 743 ms           | 770 ms        | ✅     |
| 3   | 747 ms                 | 652 to 683 ms           | 770 ms        | ✅     |

The p50 was 579 to 684 ms in the first round of a run and 391 to 495 ms in the others. The first round is slower because it also opens the database connections.

- **Machine**: laptop, Intel Core i5-1135G7 (4 cores, 8 threads), 16 GB, Windows 11, Node 26.15.0, PostgreSQL 18 in Docker Desktop. The test client runs in the same process as the API, so it takes part of the CPU time.
- **Settings**: argon2id with 19 MiB, 2 iterations and 1 lane (research R1); `UV_THREADPOOL_SIZE` at its default of 4.

Measure again whenever the hashing parameters change.

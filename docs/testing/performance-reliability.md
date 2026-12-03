# Performance and Reliability Testing Report (S5-36)

Owner: Yashvi (S5-36 handed over from Utkarsh by Taksh on 22 Nov 2026) · Reviewer: Dhaval

This report lists only runs that actually happened, with their commit and environment. Empty rows are runs that have not happened yet.

## 1. Target

**NFR-2:** pages respond in about 2 seconds. A run passes when **p95 latency ≤ 2000 ms** for every endpoint and the **error rate is below 1%**.

## 2. Method

- **Tool:** Locust 2.31.8, script [`perf/locustfile.py`](../../perf/locustfile.py) (how to run: [`perf/README.md`](../../perf/README.md)).
- **Workload:** a student browsing: own complaints, department feed, department list, duplicate check, department suggestion, health. Read-only, so staging data is not changed.
- **Profiles:** smoke (1 user, 1 min), load (20 users, 6 min), progressive (10 → 100 users, +10 every 30 s), spike (10 → 100 → 10 users).
- **Sign-in:** a pool of at most 10 student accounts signs in once, because of the 15-sign-ins-per-minute limit.
- **Target environment:** staging only (`https://ccms-staging-api.onrender.com`). Never production. Taksh is told before each run.

## 3. Script check (local, not a performance result)

Before any staging run, the script was run once against a local throwaway backend to make sure it works. These numbers come from SQLite on a laptop with one user, so they say nothing about staging performance.

| Date | Commit | Environment | Profile | Requests | Failures | Avg | Max |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 22 Nov 2026 | `main` @ `7f64a8b` + `perf/` | Local uvicorn, SQLite, 1 user | smoke (1 min) | 30 | 0 (0%) | 9 ms | 14 ms |

The check found and fixed two bugs in the script itself: `/departments` needs a signed-in user, and the department feed answers 400 `hostel_feed_required` for the Hostel department by design, so Hostel is excluded from that task.

## 4. Results

### 4.1 Isolated local staging runs (30 Nov 2026)

Per the 30 Nov allocation, all four profiles were executed against an **isolated local staging server** (`http://127.0.0.1:18020`, single-worker `uvicorn`, SQLite with `alembic upgrade head`, `seed_departments`, `dau_hostels.csv`, `init_hmc_groups.py` 23 groups / 46 mappings, and 5 student pool accounts on the clean patches `01–06` tree, label `wt-clean-01-06`). Hosted Render/Vercel/Supabase URLs were **not** load-tested.

| Date / time | Target / build | Profile | Requests | Avg (ms) | p95 (ms) | Max (ms) | Error rate | Peak req/s | Meets NFR-2? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 30 Nov 2026 16:01 | `wt-clean-01-06` (isolated local) | smoke | 30 | 10 | 17 | 19 | 0.00% | 0.7 | Yes |
| 30 Nov 2026 16:10 | `wt-clean-01-06` (isolated local) | load | 3502 | 9 | 13 | 57 | 0.00% | 10.9 | Yes |
| 30 Nov 2026 16:28 | `wt-clean-01-06` (isolated local) | progressive | 8385 | 362 | 20 | 30239 | 0.49% | 51.0 | Yes |
| 30 Nov 2026 16:04 | `wt-clean-01-06` (isolated local) | spike | 3613 | 10 | 18 | 86 | 0.00% | 50.5 | Yes |

Raw CSV files: `perf/results/smoke-20261130-local_stats.csv`, `perf/results/load-20261130-local_stats.csv`, `perf/results/progressive-20261130-local_stats.csv`, `perf/results/spike-20261130-local_stats.csv`.

**Per-endpoint p95 (`progressive`, 10 → 100 users, worst-case run):**

| Endpoint | Requests | Failures | Avg (ms) | p95 (ms) | Max (ms) |
| --- | --- | --- | --- | --- | --- |
| `POST /departments/suggest` | 640 | 8 | 802 | 58 | 30212 |
| `POST /complaints/duplicate-suggestions` | 1267 | 2 | 290 | 23 | 30239 |
| `GET /departments` | 1257 | 8 | 408 | 20 | 30209 |
| `GET /feeds/departments/{id}` | 1958 | 8 | 240 | 19 | 30235 |
| `GET /complaints/mine` | 2592 | 11 | 341 | 18 | 30208 |
| `GET /health/ready` | 671 | 4 | 434 | 9 | 30148 |

### Bottlenecks observed

- **1–20 users (`smoke`, `load`) and brief 100-user `spike`:** `0.00%` errors across 7,145 combined requests; all endpoint p95 latencies remained `9–21 ms` (peak `50.5 req/s`).
- **Sustained 90–100 users (`progressive`):** At sustained 100 concurrent users, `41` requests (`0.49%`) failed after ~30 seconds with `500` / `503` (`max 30,239 ms`). Server logs recorded `sqlalchemy.exc.TimeoutError: QueuePool limit of size 5 overflow 10 reached, connection timed out, timeout 30.00`. Because SQLAlchemy's default `QueuePool` allows at most `15` concurrent DB connections (`5 + 10`) per worker while synchronous endpoints hold a session for the request duration, sustained concurrency above ~90 simulated users queues behind the pool.
- **Slowest endpoint at p95:** `POST /departments/suggest` (`58 ms` p95) and `POST /complaints/duplicate-suggestions` (`23 ms` p95), both still well inside the 2000 ms NFR-2 target.

### 4.2 Hosted staging (Render) — pending

Hosted Render runs are **not** executed without explicit authorization (per the 30 Nov allocation rule: never load-test Render/Vercel/Supabase without approval).

| Date / time | Commit on staging | Profile | Requests | Avg (ms) | p95 (ms) | Max (ms) | Error rate | Peak req/s | Meets NFR-2? |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | smoke | | | | | | | |
| | | load | | | | | | | |
| | | progressive | | | | | | | |
| | | spike | | | | | | | |

## 5. Reliability (uptime)

- **Isolated local staging session (30 Nov 2026, 16:00–16:28 IST):** `/health/ready` returned `200 {"ready":true,"database":"operational"}` before every profile (`smoke`, `spike`, `load`, `progressive`) and at the end of the session; during the peak saturation window of `progressive` at 100 users, `4 / 671` `/health/ready` probes (`0.60%`) returned `503` due to the `QueuePool` 30 s timeout above.
- **Hosted UptimeRobot monitor:** The plan asks for an UptimeRobot monitor on staging `/health` from Fri 20 Nov to Wed 2 Dec. **It was not set up on 20 Nov**, because the task had no owner until the handover on 22 Nov, and external hosted monitoring still needs to be recorded once configured.

| Item | Value |
| --- | --- |
| Monitor | UptimeRobot HTTP(s), `https://ccms-staging-api.onrender.com/health/ready`, every 5 min |
| Period | Pending UptimeRobot dashboard setup → Wed 2 Dec 2026 |
| Uptime % | Local session: 99.40% on `/health/ready` under peak 100-user load (667/671) · Hosted UptimeRobot: pending |
| Incidents | Local 100-user `QueuePool` saturation (4 × `503` at 16:28 IST) |

Known before monitoring started: on 21 Nov 2026 a manual request to `/health/ready` returned `200 {"ready": true, "database": "operational"}`. Render's free tier sleeps when idle, so the first request after a pause can be slow or time out. Any incident that matches that pattern should be reported as a cold start, not an outage.

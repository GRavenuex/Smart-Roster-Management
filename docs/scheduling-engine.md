# Scheduling Engine Architecture — Phase 2

The Smart Roster scheduling engine lives under `backend/src/scheduling/` and is implemented as pure, deterministic TypeScript modules decoupled from the HTTP layer and UI.

## Module Breakdown

| File | Responsibility |
| --- | --- |
| `types.ts` | Domain types, constants (`Asia/Kolkata`, default shift `09:00–18:00`, max capacity `100%`). |
| `calendar.ts` | Date-only (`YYYY-MM-DD`) calendar builder, leap years, ISO weekdays (`1=Mon..7=Sun`), Mon–Sun week keys, holiday lookup. |
| `availability.ts` | Daily employee availability matrix combining approved leaves, approved comp-offs, mandatory recurring/date-range unavailability, and soft preferences. |
| `constraints.ts` | Effective assignment date checks, same-day shift validation (rejects overnight shifts explicitly), concurrent capacity sweep-line check. |
| `coverage.ts` | Operating demand evaluation (`date override → holiday/weekday rule → weekday override → default minimum_staff`) and distinct valid employee coverage calculation. |
| `generator.ts` | Deterministic greedy bottleneck-first allocator with weekly-off planning and bounded repair passes (max 3). |
| `validator.ts` | Produces coverage metrics and all 12 conflict types with deterministic `conflict_key`s. |
| `recommendations.ts` | Rule-based ranking of up to 3 strictly legally eligible backup candidates. |
| `scheduler.service.ts` | Batch DB loader (no N+1 queries), concurrency lock, atomic RPC persistence, manual editing with impact preview, publishing/revision workflow, and post-change revalidation hook. |

## Generation Stages

1. **Calendar Construction:** Builds exact month dates (28/29/30/31) in `YYYY-MM-DD` format using `Asia/Kolkata` business semantics.
2. **Batch Data Load:** Single parallel batch fetch of employees, pods, brand-processes, assignments, working rules, availability, approved leaves overlapping the month, holidays, and adjacent month boundary roster entries.
3. **Mandatory Availability Lock:** Applies approved `LEAVE`, `COMP_OFF`, and `UNAVAILABLE` entries first (cannot be overridden by working allocations). Preserved manual overrides are rechecked against mandatory leaves.
4. **Weekly-Off Planning (Mon–Sun):** Assigns required `weekly_offs_per_week`, preferring `preferred_weekly_off` and choosing days that minimize projected coverage shortages. Partial boundary weeks (`<= 3` days) without adjacent roster records avoid creating unnecessary forced shortages.
5. **Bottleneck-First Coverage Allocation:** Processes on each operating day are ordered by fewest eligible candidates ASC, highest `requiredStaff` DESC, `brand_code` ASC, `process_code` ASC. Candidates are ordered by `primary` before `backup`, capacity fit, lower daily allocation, lower monthly load, and `employee_code` tie-breaker.
6. **Bounded Repair Passes (max 3):** Attempts to fill remaining shortages by swapping non-mandatory weekly offs within the same Mon–Sun week onto zero-allocation days. Terminates immediately when a pass makes zero progress.
7. **Holiday Refinement:** Marks `HOLIDAY` only for employees with no operating assigned processes on that public holiday (365-day staff remain `WORKING`).
8. **Validation & Atomic Save:** Runs `validateRoster()` and persists entries, allocations, and conflicts via `public.save_roster_snapshot(...)` inside a single PostgreSQL transaction.

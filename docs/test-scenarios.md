# Phase 2 Test Scenarios & Executed Results

Executed via `npm test --prefix backend` (`backend/src/scheduling/scheduler.test.ts` and `backend/tests/validators.test.ts`).

| Scenario | Description | Expected Result | Status |
| --- | --- | --- | --- |
| Calendar | 28, 29 (leap 2028), 30, 31 days, Sundays, holidays, cross-month week keys | Exact dates, ISO weekdays, leap year handled | PASS |
| Shift & Capacity | 50%+30%+20% compatible vs 70%+60% exceeded vs 22:00–06:00 overnight | 100% valid, 130% exceeded, overnight rejected | PASS |
| A & F | Single-resource multi-process employee on approved leave vs pending leave | Approved leave triggers 3 `LEAVE_COVERAGE_CONFLICT` rows; pending leave stays `WORKING` with 3 allocations | PASS |
| B & C | Multi-resource brand with 3 employees, CS requires 2, 1 on leave | Remaining 2 cover CS (`COVERED`, 2/2) | PASS |
| D | 365-day vs holiday-off vs Sundays+holidays-off + override on closed holiday | Closed holiday not reopened without explicit flag; Sunday closed on Brand C | PASS |
| E | Employee assigned across 2 brands takes sick leave | `MULTI_BRAND_IMPACT` warning emitted alongside coverage shortages | PASS |
| G, I & Backups | Backup recommendation with 1 on leave, 1 free backup, 1 at 100%, 1 unassigned | Returns only the eligible free backup employee | PASS |
| H | Employee prefers Sunday off, brand closed Monday & open Sunday | Moves WO to Monday in full weeks; boundary 3-day week avoids forced gap; emits `PREFERENCE_VIOLATION` warning | PASS |
| Dedup Keys | Repeated `validateRoster()` calls on same schedule | Identical `conflict_key` set, 0 duplicates | PASS |
| Performance | 32×25×31 and 64×50×31 month generation | 32×25: `186.81 ms`; 64×50: `466.40 ms` | PASS |
| Validators | Phase 1 employee, assignment, working rule, availability, leave, holiday | All 5 Phase 1 test suites continue passing | PASS |

Total automated tests: **15/15 PASS** (1,480.75 ms total).

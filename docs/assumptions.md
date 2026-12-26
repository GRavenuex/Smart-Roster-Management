# Domain Assumptions & Data Modeling Decisions

## 1. Weekday Numbering Convention

ISO-8601 integer numbering is used uniformly across PostgreSQL check constraints, backend Zod validators, JSONB keys, and frontend UI components:

| Integer | Day |
| --- | --- |
| `1` | Monday |
| `2` | Tuesday |
| `3` | Wednesday |
| `4` | Thursday |
| `5` | Friday |
| `6` | Saturday |
| `7` | Sunday |

This convention is applied to:

- `employees.preferred_weekly_off`
- `working_rules.working_days` (`INTEGER[]`)
- `working_rules.weekday_staffing_overrides` (keys `"1"`..`"7"`)
- `employee_availability.weekday`

---

## 2. Employee Working Hours & Weekly-Off Entitlement

- Default operational shift hours are modeled per working rule or per assignment (commonly `09:00–18:00` or `10:00–18:00`, with an early `08:00–17:00` shift on high-volume brands such as `FreshBasket` and `PeakGear`).
- Each employee has:
  - `weekly_offs_per_week` (default `1`, allowed `0–3`; two seeded employees have `2` approved weekly offs).
  - `preferred_weekly_off` (soft preference — the Phase 2 scheduler may override this when required by coverage).
- Mandatory unavailability (e.g., academic commitments, medical recovery, contractually fixed weekly off) is stored separately in `employee_availability` with `is_mandatory = true` so soft preferences and hard constraints are never conflated.

---

## 3. Allocation Percentage Meaning

- `employee_assignments.allocation_percentage` (`1–100`) represents an **estimated share of an employee's working capacity** dedicated to a specific brand-process.
- Multiple concurrent assignments for the same employee (especially across processes of the same brand, such as Rahul Sharma on `AeroFit` handling `CS 50%`, `ACC 25%`, `NDR 25%`) are **valid and intentional** — they are NOT treated as automatic conflicts.
- When simultaneous active assignments for an employee exceed `100%`, the backend returns a **non-blocking capacity warning** so managers remain aware without blocking legitimate temporary backup coverage.

---

## 4. Pod Lead Responsibilities

- Pod leads are stored as regular records inside `public.employees` (designation `Pod Lead`) and linked via `pods.lead_employee_id`.
- A pod lead must be an **active employee belonging to that same pod**.
- Moving or deactivating an employee who currently leads an active pod is blocked at both the API service layer and PostgreSQL trigger layer until a replacement lead is assigned.
- Phase 1 intentionally supports a single `operations_manager` login role rather than separate pod-lead/employee portals.

---

## 5. Primary vs. Backup Resource Definitions

- **Primary:** Dedicated/first-line employee expected to cover the brand-process on normal operating days.
- **Backup:** Secondary trained employee eligible to cover gaps caused by weekly offs, approved leaves, comp-offs, or peak-day staffing overrides.

---

## 6. Brand Operating Rules

- Operating rules are attached to **`brand_processes`** (one rule per brand-process), NOT directly to `brands`. This allows a single brand to run Customer Support (`CS`) on a 365-day schedule while running `ACC` or `NDR` on a Sundays-and-holidays-off or Mon–Fri custom schedule.
- Predefined patterns automatically populate weekday selections and holiday toggles:
  - `365_days`: days `[1..7]`, `works_on_public_holidays = true`
  - `daily_except_holidays`: days `[1..7]`, `works_on_public_holidays = false`
  - `sundays_and_holidays_off`: days `[1..6]`, `works_on_public_holidays = false`
  - `custom`: manager chooses any non-empty subset of days and holiday behavior
- Contradictory combinations (e.g., selecting `sundays_and_holidays_off` with Sunday enabled, or adding a weekday override for a non-operating day) are rejected by Zod validation.
- Public holidays do **not** automatically grant every employee a day off; coverage requirements are dictated by each brand-process's `works_on_public_holidays` flag.

---

## 7. Leave & Comp-off Handling

- Leave durations are calculated in **inclusive calendar days** (`end_date - start_date + 1`).
- Overlapping **approved** leaves for the same employee are blocked at both API and database (`btree_gist` exclusion constraint) levels.
- Only leaves with `status = 'approved'` (including approved `comp_off`) are treated as mandatory unavailability by the future Phase 2 scheduling engine. Pending, rejected, and cancelled leaves remain tracked for visibility only.
- Deleting a leave via the API safely transitions it to `cancelled` rather than erasing historical records.

---

## 8. Sample Dataset Distribution (`supabase/seed.sql`)

- **Demo Month:** January 2027 (with two active leaves also spanning `2026-12-24` so the dashboard displays live leave data on the assessment date).
- **Baseline Distribution:**
  - 4 pods × 8 employees = **32 distinct employees** (4 pod leads included inside the 32).
  - **25 brands** total:
    - `BRD001`–`BRD020`: **20 single-resource brands (80%)**, each staffed by 1 distinct employee (`EMP001`–`EMP020`) managing 2–3 processes.
    - `BRD021`–`BRD023`: **3 two-resource brands** (`EMP021`–`EMP026`).
    - `BRD024`–`BRD025`: **2 three-resource brands** (`EMP027`–`EMP032`).
- **How 80% is Preserved with Cross-Brand Assignments:** All cross-brand backup assignments (`EMP022`, `EMP024`, `EMP026`, `EMP029`, `EMP032`) are placed strictly among the 5 multi-resource brands. Consequently, the 20 single-resource brands keep **exactly 1 distinct active employee each** (`20 / 25 = 80.0%`).
- **Intentional Phase 2 Conflict Scenarios Seeded:**
  1. `EMP001` approved leave (`2027-01-18` to `2027-01-20`) leaves single-resource 365-day `UrbanWear` (`BRD001`) CS uncovered.
  2. `EMP021` approved leave (`2027-01-11` to `2027-01-13`) drops `CloudWear` (`BRD021`) CS below its `minimum_staff = 2`.
  3. `EMP027` mandatory date-range unavailability (`2027-01-14` to `2027-01-15`) overlaps with `PeakGear` (`BRD024`) mid-month sale peak (`minimum_staff = 3` on `2027-01-15`).
  4. `EMP031` approved comp-off on `2027-01-15` (Friday) drops `NovaBeauty` (`BRD025`) CS below its Friday override (`minimum_staff = 3`).

---

## 9. Phase 2 Scheduling Engine Assumptions

- **Business Timezone:** `Asia/Kolkata` (`YYYY-MM-DD` date-only strings; no UTC day-shifting).
- **Default Shift:** `09:00–18:00` when a working rule or assignment omits shift times. Only same-day shifts are supported in Phase 2; overnight shifts (`end <= start`) are rejected cleanly with `INCOMPATIBLE_SHIFT`.
- **Working Week:** Monday to Sunday (`ISO 1..7`). For boundary weeks crossing month ends, adjacent month roster entries (`draft` or `published`) are loaded when present. If adjacent data does not exist, mandatory weekly-off checks apply strictly to fully observable 7-day weeks and boundary status is disclosed in the UI.
- **Headcount vs. Capacity:** Any valid positive allocation (`1–100%`) counts as **1 distinct eligible employee** toward a process's `minimum_staff` headcount. Allocation percentage separately governs working capacity (`sum <= 100%` per employee per day). Compatible partial multi-process assignments (e.g., `50% + 30% + 20% = 100%`) are valid even with overlapping shift windows.
- **Closed-Day Override Rule:** Date-specific staffing overrides apply to operating days and do **not** reopen a closed weekday or closed public holiday unless `reopen_closed_day: true` is explicitly provided on the override object.
- **Standby Employees:** An active available employee marked `WORKING` with 0 process allocations represents standby/internal capacity and is **not** counted toward any brand-process coverage.
- **Public Holidays:** `HOLIDAY` (`PH`) is assigned only when it is a public holiday and the employee has no operating assigned processes that day. Employees serving 365-day processes remain scheduled `WORKING`.
- **Algorithm Scope:** Deterministic greedy bottleneck-first scheduling with up to 3 bounded repair passes. Guarantees repeatability and fast execution (`< 200 ms` for 32×25×31), not global mathematical optimality.
- **Impossible Schedules:** When no eligible employee is available, the scheduler preserves mandatory leave/unavailability constraints, records critical conflicts (`ZERO_COVERAGE` / `LEAVE_COVERAGE_CONFLICT` / `INSUFFICIENT_STAFFING`), keeps the roster in `draft`, and blocks publishing.

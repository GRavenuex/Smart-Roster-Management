# Smart Roster Management System

A full-stack workforce and operations scheduling platform built for the **Datastraw Full Stack AI Developer Internship** assessment. It enables an operations manager to manage employees, D2C brands, operational pods, business processes, resource assignments, working rules, leaves, and holidays — and generate, validate, edit, publish, report on, and export monthly rosters.

---

## Live Demo

- **Application URL (Vercel):** https://smart-roster-management-olive.vercel.app
- **Backend API Health Check:** https://smart-roster-management-olive.vercel.app/api/health
- **Demo Credentials:** Provided privately in the assessment submission email *(never committed to GitHub)*.

---

## Key Features

- **Operations Overview (`/dashboard`):** Live KPIs, selectable roster month, **Employee Availability by Pod** horizontal bar chart, **Brand Staffing** donut ring (`20` Single / `5` Multi), **Coverage Alerts**, Pod Overview, and next 5 upcoming approved leaves.
- **Master Data Management:** Full CRUD, search, filters, pagination, and safe soft-archiving for **Employees** (with recurring & date-range unavailability), **Brands** (with process linking & dynamic staffing classification), **Pods** (with deferred lead assignment & member transfers), and **Processes** (`CS`, `ACC`, `NDR`, `RET`).
- **Resource Assignments (`/assignments`):** Many-to-many employee ↔ brand-process allocations (`primary`/`backup`), allocation %, shift windows, effective date ranges, overlap guards, and >100% capacity warnings.
- **Working Rules (`/working-rules`):** `365_days`, `daily_except_holidays`, `sundays_and_holidays_off`, and `custom` patterns, 7-day weekday checkboxes, holiday toggle, minimum staffing, weekday overrides, and date-specific peak overrides.
- **Leaves & Holidays (`/leaves-holidays`):** Two tabs for employee leaves/comp-offs (approve/reject/cancel, inclusive day count, overlapping approved leave guard) and configurable public holidays.
- **Monthly Roster (`/roster`):** Deterministic generation, regeneration (preserve manual overrides or full reset), **5 integrated views** (`Company`, `Pod`, `Brand`, `Process`, `Employee`), sticky employee column & date headers, `W / WO / L / CO / PH / UA` status pills, conflict severity indicators, manual cell editing with live **impact preview**, publishing/revision workflow, and **Export CSV**.
- **Scheduling Conflicts (`/conflicts`):** 12 conflict types with deterministic deduplication keys, filters, details modal, and **rule-based ranked backup recommendations** (top 3 eligible candidates) with one-click apply & revalidate.
- **Reports (`/reports`):** **Employee Monthly Summary**, **Brand & Process Coverage**, and **Conflict Summary** (with formula-safe, UTF-8 BOM CSV exports for Roster, Coverage, and Conflicts).
- **Post-Generation Change Handling:** Mutations to leaves, availability, assignments, working rules, holidays, or employee status automatically revalidate overlapping draft rosters and flag affected published rosters as **Needs attention**.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Radix UI primitives, React Router DOM, Lucide React, React Hook Form, Zod
- **Backend:** Node.js, Express.js, TypeScript, Zod validation, Helmet, CORS, centralized error handling
- **Database & Auth:** Supabase PostgreSQL, Row Level Security (RLS), Supabase Auth (`@supabase/supabase-js`)
- **Deployment Config:** Vercel (`frontend/vercel.json`), Render (`render.yaml`), Supabase

---

## Architecture

```mermaid
flowchart LR
    U["Operations Manager (Browser)"] --> FE["React + Vite SPA (Vercel)"]
    FE -- "HTTPS + Bearer JWT" --> BE["Express + TypeScript API (Render)"]
    BE -- "Request-scoped Supabase Client (RLS)" --> DB["Supabase PostgreSQL + Auth"]
    BE --> SE["Deterministic Scheduling Engine (backend/src/scheduling/)"]
```

---

## Database Design (15 Normalized Tables)

```mermaid
erDiagram
    pods ||--o{ employees : "contains"
    employees ||--o| pods : "leads (deferred FK)"
    brands ||--o{ brand_processes : "configures"
    processes ||--o{ brand_processes : "used_by"
    brand_processes ||--o| working_rules : "has_rule"
    employees ||--o{ employee_assignments : "assigned"
    brand_processes ||--o{ employee_assignments : "staffed_by"
    employees ||--o{ employee_availability : "constrains"
    employees ||--o{ leaves : "takes"
    rosters ||--o{ roster_entries : "contains"
    employees ||--o{ roster_entries : "scheduled"
    roster_entries ||--o{ roster_allocations : "splits_into"
    brand_processes ||--o{ roster_allocations : "covered_by"
    rosters ||--o{ conflicts : "reports"
```

Standalone tables: `profiles` (1:1 with `auth.users`), `holidays`.

---

## Scheduling Algorithm

Implemented as pure deterministic TypeScript modules in `backend/src/scheduling/`:

1. **Calendar (`calendar.ts`):** Exact `YYYY-MM-DD` dates (`Asia/Kolkata`, leap-year safe), ISO weekdays (`1=Mon..7=Sun`), Mon–Sun week keys.
2. **Availability (`availability.ts`):** Applies approved leaves/comp-offs and mandatory recurring/date-range unavailability first; keeps pending/rejected/cancelled leaves non-blocking.
3. **Demand (`coverage.ts`):** Evaluates operating rules with precedence: `date override → holiday & weekday rule → weekday override → default minimum_staff`. Closed-day overrides do not reopen closed days unless `reopen_closed_day: true`.
4. **Weekly-Off Planning (`generator.ts`):** Allocates mandatory `weekly_offs_per_week` per Mon–Sun week, preferring `preferred_weekly_off` and choosing days that minimize shortage risk.
5. **Bottleneck-First Coverage Allocation:** Processes ordered by fewest eligible candidates ASC, highest `requiredStaff` DESC; candidates ordered `primary → backup`, capacity fit, lower load, and `employee_code` tie-breaker. Compatible partial multi-process assignments (`50% + 30% + 20% = 100%`) are supported.
6. **Bounded Repair Passes (max 3):** Swaps non-mandatory weekly offs onto zero-allocation days inside the same week when it strictly reduces shortages.
7. **Validation (`validator.ts`):** Detects all 12 conflict types using stable `conflict_key` deduplication.
8. **Atomic Save:** Persists entries, allocations, and conflicts inside a single PostgreSQL transaction (`save_roster_snapshot` RPC).

*Note: This deterministic greedy heuristic with bounded repair is fast (`~260 ms` for 32×25×31) and reproducible, not guaranteed globally mathematically optimal.*

---

## Sample Dataset (Verified in Live Supabase)

- **32** active employees across **4** operational pods (`Pod Alpha`, `Pod Beta`, `Pod Gamma`, `Pod Delta`, 8 per pod, 4 pod leads included inside the 32).
- **25** active D2C brands: **20 single-resource (80%)**, **3 two-resource**, **2 three-resource**, **0 unassigned**.
- **4** processes (`CS`, `ACC`, `NDR`, `RET`), **62** working rules, **74** assignments (cross-brand backups strictly among multi-resource brands so the 20 single-resource brands remain exactly 1 distinct employee each), **12** leaves (demo month **January 2027** + active Dec 2026 leaves), and **8** illustrative public holidays.

---

## Installation & Environment Setup

```powershell
# 1. Install dependencies
npm install --prefix backend
npm install --prefix frontend

# 2. Copy env templates & add your Supabase URL + anon/publishable key
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env

# 3. Run SQL migrations in Supabase SQL Editor (in order)
#    supabase/migrations/0001_initial_schema.sql
#    supabase/migrations/0002_rls_and_triggers.sql
#    supabase/migrations/0003_phase2_scheduling.sql
#    supabase/seed.sql

# 4. Run dev servers
npm run dev:backend    # http://localhost:5000
npm run dev:frontend   # http://localhost:5173
```

### Environment Variables

**Backend (`backend/.env`):** `PORT`, `NODE_ENV`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FRONTEND_URL`  
**Frontend (`frontend/.env`):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`

*Never expose `service_role` keys or database passwords in frontend code or Git commits.*

---

## Testing & Verification

```powershell
npm run typecheck
npm run build
npm run lint
npm test --prefix backend
```

See [docs/final-test-report.md](file:///d:/smart%20roaster/docs/final-test-report.md) and [docs/test-scenarios.md](file:///d:/smart%20roaster/docs/test-scenarios.md) for actual executed results and benchmarks.

---

## Assessment — How I Think

### 1. How did you model employees, brands, processes, pods, and their relationships?
I used a normalized PostgreSQL schema with UUID keys and explicit join tables: `pods` contain `employees` (1:N), and `pods.lead_employee_id` references `employees` via a deferred circular foreign key enforced by triggers so a pod lead must be an active member of that pod. `brands` connect to `processes` through `brand_processes` (unique pair), which owns both its own `working_rules` (1:1) and many-to-many `employee_assignments` (`primary`/`backup`, `allocation_percentage`, shift times, effective date range). Crucially, daily scheduling separates `roster_entries` (one attendance status per employee per day) from `roster_allocations` (multiple brand-process slices per working day) so multi-process work is represented cleanly without false double-booking.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
It batch-loads active master data and adjacent boundary-week entries, locks approved leaves/comp-offs and mandatory unavailability, plans Monday–Sunday weekly offs minimizing coverage impact while preferring each employee's preferred day, allocates operating brand-processes bottleneck-first (`primary → backup` within 100% daily capacity and compatible same-day shifts), runs up to 3 bounded repair passes, and then executes `validateRoster()`. Mandatory constraints produce `critical` conflicts (blocking publishing); unmet preferences produce `warning` conflicts (requiring acknowledgement to publish).

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
Brand staffing classification (`Unassigned`, `Single Resource`, `Multi Resource`) is computed dynamically from distinct active assigned employees (counting both primary and backup). In scheduling, processes are evaluated individually — a multi-resource brand can have `CS` understaffed while `ACC` and `NDR` remain covered. Employees on different processes are never treated as interchangeable unless they hold an eligible effective assignment for that specific brand-process. Each valid positive allocation counts as one distinct headcount resource toward `minimum_staff`.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
Mandatory unavailability (approved leave, comp-off, or recurring/date-range mandatory constraint) always wins over working allocations: the employee is marked `LEAVE`, `COMP_OFF`, or `UNAVAILABLE`, incompatible allocations are removed, and coverage is recalculated for every process that employee covered. Affected brand-processes receive explicit `LEAVE_COVERAGE_CONFLICT` or `ZERO_COVERAGE` critical records (plus a grouped `MULTI_BRAND_IMPACT` warning if 2+ brands are impacted). The recommendation engine searches strictly for eligible, available backups with free capacity; if none exist, it clearly states that additional qualified staffing or an operational change is required instead of fabricating a solution.

### 5. How does your system handle conflicting requirements or insufficient staffing?
Constraints are strictly separated into **mandatory** (`critical`) and **preference** (`warning`). Preferred weekly offs can be shifted within the same week to preserve mandatory coverage (emitting a `PREFERENCE_VIOLATION` warning), whereas approved leaves and mandatory weekly-off entitlements are never silently dropped. Bounded repair attempts swap non-mandatory weekly offs onto zero-allocation days when safe. Any unresolved mandatory conflict keeps the roster in `draft`, explains the shortage in plain English, and blocks publishing on the backend.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
**Automated:** monthly roster generation, calendar/holiday evaluation, availability enforcement, process-level coverage calculation, conflict detection/deduplication, ranked backup recommendations, post-change revalidation, and report aggregation.  
**Human-controlled:** approving/rejecting leaves, configuring working rules and staffing overrides, confirming backup assignments, editing manual overrides (with live impact preview), creating revisions of published rosters, and publishing schedules. Operations managers carry client SLA and employee-fairness accountability, so the tool provides deterministic evidence and recommendations while keeping consequential decisions explicitly confirmed.

### 7. If the company doubled its team and brand count, what would you change about your solution?
My measured benchmark already runs **64 employees × 50 brands × 31 days in ~470–610 ms** in-memory with zero N+1 queries, so no microservices or Redis are warranted yet. At larger scale I would: (1) paginate the Company roster grid by pod/page on the frontend, (2) scope `revalidateAffectedRosters()` strictly to affected dates/employees instead of scanning the full month, (3) add a lightweight background job queue only if RPC save latency or generation exceeds a few seconds, and (4) consider an ILP/constraint solver (e.g., OR-Tools sidecar) if complex multi-shift fairness constraints emerge.

### 8. If you had one additional week to work on this, what would you improve first?
1. Support overnight shifts (`end < start`) across midnight boundaries.
2. Add multi-week weekly-off fairness scoring so weekend offs rotate evenly across months.
3. Add an audit log table tracking every manual roster edit, override reason, and revision diff (`v1` vs `v2`).
4. Add end-to-end Playwright browser tests covering live auth, manual editing, backup application, and CSV downloads.

---

## Assumptions, Limitations & Future Improvements

- **Key Assumptions:** `Asia/Kolkata` timezone, `09:00–18:00` default shift, same-day shifts only, Mon–Sun working weeks, closed-day date overrides require explicit `reopen_closed_day`, standby `WORKING` employees with 0 allocations do not count toward coverage. See [docs/assumptions.md](file:///d:/smart%20roaster/docs/assumptions.md).
- **Future Improvements:** Overnight shifts, stronger constraint optimization, weekend-off fairness rotation, multi-level approval workflows, email notifications, and audit-diff history.

---

## Documentation Index

- [Architecture](file:///d:/smart%20roaster/docs/architecture.md)
- [Approach Note](file:///d:/smart%20roaster/docs/approach-note.md)
- [Assumptions](file:///d:/smart%20roaster/docs/assumptions.md)
- [Scheduling Engine](file:///d:/smart%20roaster/docs/scheduling-engine.md)
- [Scheduling Flow](file:///d:/smart%20roaster/docs/scheduling-flow.md)
- [Conflict Types](file:///d:/smart%20roaster/docs/conflict-types.md)
- [Demo Guide (5 Min)](file:///d:/smart%20roaster/docs/demo-guide.md)
- [Deployment Guide](file:///d:/smart%20roaster/docs/deployment-guide.md)
- [Test Scenarios](file:///d:/smart%20roaster/docs/test-scenarios.md)
- [Final Test Report](file:///d:/smart%20roaster/docs/final-test-report.md)
- [Phase 3 Status](file:///d:/smart%20roaster/docs/phase-3-status.md)

# Approach Note — Smart Roster Management System

**Candidate:** Aditya Shamrao Shetake  
**Assessment:** Datastraw Full Stack AI Developer Internship

## Operational Problem

Operations teams supporting 25+ D2C brands across multiple processes (Customer Support, Abandoned Cart Conversions, NDR Management, Customer Retention) face a constrained scheduling problem: ~80% of brands rely on a single dedicated associate covering multiple processes, while multi-resource brands share staff across different operating calendars (365-day, daily except holidays, Sundays & holidays off, custom) and peak-day staffing overrides.

## Architecture & Database Design

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Radix UI primitives, React Router DOM, React Hook Form + Zod.
- **Backend:** Node.js, Express, TypeScript, Zod validation, request-scoped Supabase client (forwarding user JWT so PostgreSQL RLS applies on every query).
- **Database:** Supabase PostgreSQL with 15 normalized tables (`profiles`, `pods`, `employees`, `brands`, `processes`, `brand_processes`, `employee_assignments`, `working_rules`, `employee_availability`, `leaves`, `holidays`, `rosters`, `roster_entries`, `roster_allocations`, `conflicts`).
- **Key Modeling Decision:** Separating `roster_entries` (one daily attendance status per employee) from `roster_allocations` (multiple compatible brand-process slices per working day) allows one associate to cover CS (50%), ACC (30%), and NDR (20%) on the same day without triggering false double-booking conflicts.

## Scheduling Approach & Trade-offs

I chose a **deterministic, rule-based greedy scheduling engine with bounded repair passes (max 3)** written in pure TypeScript (`backend/src/scheduling/`) instead of an LLM API or heavy external solver:

- **Repeatability:** Identical inputs always yield identical rosters and conflict sets (`conflict_key` deduplication).
- **Speed:** Generates a full 32-employee × 25-brand × 31-day month in **~260 ms** (64×50 in **~470–610 ms**).
- **Constraint Separation:** Mandatory constraints (approved leaves/comp-offs, mandatory unavailability, operating days, minimum staffing, assignment eligibility, capacity ≤ 100%, same-day shift validity, mandatory weekly offs) are never silently bypassed; soft preferences (preferred weekly off) may shift to protect coverage while emitting a `warning`.
- **Human-in-the-Loop:** Automation handles roster generation, coverage math, conflict detection, backup ranking, and post-change revalidation. Humans retain authority over leave approvals, working rules, confirming backup assignments, resolving critical conflicts, and publishing rosters.

## Known Trade-offs

- Same-day shifts only (`overnight` shifts explicitly rejected rather than miscomputed).
- Greedy heuristic does not guarantee global mathematical optimality, though bounded repair resolves single-week weekly-off conflicts deterministically.

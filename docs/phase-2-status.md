# Phase 2 Status Report

## Completed Functionality

- Incremental SQL migration (`supabase/migrations/0003_phase2_scheduling.sql`) with enhanced `rosters`, `roster_entries`, `roster_allocations`, `conflicts`, partial unique indexes for draft/published revisions, and transactional RPCs (`save_roster_snapshot`, `reconcile_roster_conflicts`).
- Deterministic TypeScript scheduling engine (`backend/src/scheduling/`) with pure testable modules and 15/15 passing tests.
- Complete Phase 2 REST API (`/api/rosters/*`, `/api/conflicts/*`) with concurrency locks, impact previews, backup recommendations, draft/publish/revise workflow, and automatic post-generation revalidation hooks across Phase 1 services.
- Monthly Roster page (`/roster`) with all 5 views (`Company`, `Pod`, `Brand`, `Process`, `Employee`), sticky headers/columns, `W/WO/L/CO/PH/UA` status pills, legend, cell edit modal with impact preview, regenerate modal (preserve manual overrides option), and publish acknowledgement dialog.
- Scheduling Conflicts page (`/conflicts`) with 4 summary cards, full filters, conflict details modal, and rule-based ranked backup recommendations with one-click apply & revalidate.
- Updated Dashboard (`/dashboard`) with compact live current-month roster summary and quick actions.
- Documentation (`scheduling-engine.md`, `scheduling-flow.md`, `conflict-types.md`, `test-scenarios.md`, `assumptions.md`, `phase-2-status.md`, `README.md`).

## Manual Database Action Required

- Execute `supabase/migrations/0003_phase2_scheduling.sql` in **Supabase SQL Editor** once so the new columns, constraints, partial unique indexes, and atomic RPC functions (`save_roster_snapshot`, `reconcile_roster_conflicts`) are live in your Supabase database.

## Known Limitations

- Overnight shifts (`end <= start`) are explicitly rejected in Phase 2 (same-day shifts only).
- Greedy heuristic with bounded repair passes (max 3) does not guarantee a globally optimal schedule.
- Boundary weeks missing adjacent-month roster records do not enforce unobservable mandatory weekly-off counts (documented in UI banner and `docs/assumptions.md`).
- Post-generation revalidation hooks gracefully skip if `0003_phase2_scheduling.sql` has not yet been applied.

## Phase 3 Integration Points

- Historical published/archived rosters and resolved conflict timestamps (`resolved_at`, `published_at`, `version`, `parent_roster_id`) are persisted for future analytics, utilization reports, and CSV/PDF exports.

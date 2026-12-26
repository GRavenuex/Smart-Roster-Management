# System Architecture — Smart Roster (Phase 1)

## 1. High-Level Overview

Smart Roster uses a clean 3-tier monorepo architecture:

```text
React + Vite SPA (frontend)
        │  HTTPS + Supabase JWT (Bearer token)
        ▼
Node.js + Express REST API (backend)
        │  Request-scoped Supabase client (anon key + user JWT)
        ▼
Supabase PostgreSQL + Auth + RLS (supabase)
```

No `service_role` key is ever exposed to the frontend or required for normal Phase 1 CRUD operations. Every backend request constructs a per-request Supabase client forwarding the caller's access token so PostgreSQL Row Level Security (RLS) enforces authorization at the database layer as well as in Express middleware.

---

## 2. Frontend Architecture (`frontend/`)

- **Routing:** React Router DOM (`App.tsx`) with public `/login` and protected routes nested under `ProtectedRoute` → `AppLayout`.
- **State:** Local component state per page for straightforward fetching and mutations; React Context is used strictly for `AuthContext` (Supabase session + profile role check) and `ToastContext` (notifications).
- **API Layer:** `services/apiClient.ts` attaches the active Supabase access token automatically, parses the standardized `{ success, data, message, errors, meta }` response envelope, and surfaces typed `ApiError` instances.
- **UI Kit:** Minimal Tailwind CSS + Radix UI primitives styled with a professional blue/slate workforce management palette (`#2563EB`, `#F8FAFC`, `#0F172A`, `#64748B`, `#E2E8F0`).
- **Responsive Layout:** Fixed sidebar on desktop (`lg:`), collapsible slide-over drawer on tablet/mobile, horizontally scrollable tables on compact screens.

---

## 3. Backend Architecture (`backend/`)

Layered request pipeline:

1. **Middleware:** `helmet` → `cors` (restricted to `FRONTEND_URL`) → `express.json`
2. **Auth (`middleware/auth.ts`):** Verifies the Bearer token via `supabase.auth.getUser(token)`, loads `public.profiles`, confirms `role === 'operations_manager'`, and attaches a request-scoped `SupabaseClient`.
3. **Validation (`middleware/errorHandler.ts`):** `validateBody(zodSchema)` validates and normalizes payloads before controllers run.
4. **Controllers:** Thin HTTP layer parsing UUID params and returning `sendSuccess()` responses.
5. **Services:** Business logic, cross-table checks (e.g., pod lead membership, active brand/process verification, >100% allocation warnings, overlapping approved leave checks), and safe soft-archiving.
6. **Error Handling:** `mapSupabaseError` translates PostgreSQL codes (`23505`, `23P01`, `23503`, `23514`, `P0001`) into user-friendly `AppError` messages without leaking internal SQL details.

---

## 4. Database Schema & Relationships

### Phase 1 Operational Tables (11 tables)

```text
auth.users ──1:1── profiles

pods ──1:N── employees
  └── lead_employee_id ──N:1── employees (deferred circular FK)

brands ──1:N── brand_processes ──N:1── processes
                      │
                      ├──1:1── working_rules
                      └──1:N── employee_assignments ──N:1── employees

employees ──1:N── employee_availability
employees ──1:N── leaves
holidays (standalone calendar reference)
```

### Phase 2 Prepared Tables (4 tables)

```text
rosters ──1:N── roster_entries ──1:N── roster_allocations
   │                  │                        ├── N:1 employee_assignments (nullable)
   │                  │                        └── N:1 brand_processes
   │                  └── N:1 employees
   └──1:N── conflicts (nullable employee_id & brand_process_id)
```

### Database-Level Integrity Highlights

- **Circular FK:** `pods.lead_employee_id` is added via `ALTER TABLE ... DEFERRABLE INITIALLY DEFERRED` after `employees` exists.
- **Pod Lead Triggers:** `trg_validate_pod_lead` guarantees a pod lead is active and belongs to the pod; `trg_protect_pod_lead_employee` blocks moving or deactivating an active pod lead until reassigned.
- **Exclusion Constraints (`btree_gist`):**
  - `ex_no_overlapping_active_assignments` prevents overlapping active periods for the same `(employee_id, brand_process_id)`.
  - `ex_no_overlapping_approved_leaves` prevents overlapping approved leaves for the same `employee_id`.
- **RLS:** Enabled on all 15 tables with `public.is_operations_manager()` policies.

---

## 5. Authentication Flow

1. User submits email & password on `/login`.
2. Frontend calls `supabase.auth.signInWithPassword()`.
3. Frontend verifies a matching `public.profiles` row exists with `role = 'operations_manager'`. If not, it immediately signs out and displays an access-denied message.
4. Supabase persists the session in browser storage and refreshes JWTs automatically.
5. Every backend API call includes `Authorization: Bearer <access_token>`.
6. Backend independently re-verifies the JWT and profile role on every protected route.

---

## 6. How Phase 1 Supports the Phase 2 Scheduling Engine

Every input required by the future scheduling algorithm is normalized and validated:

- **Demand:** `brand_processes` + `working_rules` (`working_days`, `works_on_public_holidays`, `minimum_staff`, `weekday_staffing_overrides`, `date_staffing_overrides`, shift times) + `holidays`.
- **Eligibility & Capacity:** `employee_assignments` (`primary` vs `backup`, `allocation_percentage`, effective date windows, shifts).
- **Hard Constraints:** Approved rows in `leaves` (including `comp_off`), `employee_availability` rows where `is_mandatory = true`.
- **Soft Preferences:** `employees.preferred_weekly_off`, `employees.weekly_offs_per_week`, `employee_availability` rows where `is_mandatory = false`.
- **Outputs (Prepared):** `rosters` (month/year header), `roster_entries` (one attendance status per employee per day), `roster_allocations` (separate brand-process coverage slices so one employee can cover multiple processes on the same day), and `conflicts`.

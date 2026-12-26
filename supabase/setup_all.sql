-- =============================================================================
-- Smart Roster Management System â€” Phase 1 Schema Migration
-- File: 0001_initial_schema.sql
--
-- Weekday numbering convention (ISO-8601, used consistently across all tables):
--   1 = Monday
--   2 = Tuesday
--   3 = Wednesday
--   4 = Thursday
--   5 = Friday
--   6 = Saturday
--   7 = Sunday
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- -----------------------------------------------------------------------------
-- Utility trigger function for automatic updated_at timestamps
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- Table 1: profiles (linked to auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer'
    CHECK (role IN ('operations_manager', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Table 2: pods
-- Note: lead_employee_id FK is added after employees table is created to
-- cleanly resolve the circular relationship between pods and employees.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pod_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  lead_employee_id UUID NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pods_code_not_blank CHECK (btrim(pod_code) <> ''),
  CONSTRAINT pods_name_not_blank CHECK (btrim(name) <> '')
);

-- -----------------------------------------------------------------------------
-- Table 3: employees
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  designation TEXT NOT NULL,
  pod_id UUID NOT NULL REFERENCES public.pods(id) ON DELETE RESTRICT,
  joining_date DATE NOT NULL DEFAULT CURRENT_DATE,
  preferred_weekly_off SMALLINT NULL
    CHECK (preferred_weekly_off IS NULL OR preferred_weekly_off BETWEEN 1 AND 7),
  weekly_offs_per_week SMALLINT NOT NULL DEFAULT 1
    CHECK (weekly_offs_per_week BETWEEN 0 AND 3),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT employees_code_not_blank CHECK (btrim(employee_code) <> ''),
  CONSTRAINT employees_name_not_blank CHECK (btrim(full_name) <> ''),
  CONSTRAINT employees_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

-- Resolve circular foreign key: pods.lead_employee_id -> employees.id
ALTER TABLE public.pods
  DROP CONSTRAINT IF EXISTS fk_pods_lead_employee;
ALTER TABLE public.pods
  ADD CONSTRAINT fk_pods_lead_employee
  FOREIGN KEY (lead_employee_id) REFERENCES public.employees(id)
  ON DELETE SET NULL
  DEFERRABLE INITIALLY DEFERRED;

-- -----------------------------------------------------------------------------
-- Table 4: brands
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  industry TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT brands_code_not_blank CHECK (btrim(brand_code) <> ''),
  CONSTRAINT brands_name_not_blank CHECK (btrim(name) <> '')
);

-- -----------------------------------------------------------------------------
-- Table 5: processes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  process_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT processes_code_not_blank CHECK (btrim(process_code) <> ''),
  CONSTRAINT processes_name_not_blank CHECK (btrim(name) <> '')
);

-- -----------------------------------------------------------------------------
-- Table 6: brand_processes
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.brand_processes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  process_id UUID NOT NULL REFERENCES public.processes(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_brand_processes_brand_process UNIQUE (brand_id, process_id)
);

-- -----------------------------------------------------------------------------
-- Table 7: employee_assignments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  brand_process_id UUID NOT NULL REFERENCES public.brand_processes(id) ON DELETE RESTRICT,
  assignment_type TEXT NOT NULL DEFAULT 'primary'
    CHECK (assignment_type IN ('primary', 'backup')),
  allocation_percentage INTEGER NOT NULL
    CHECK (allocation_percentage BETWEEN 1 AND 100),
  shift_start TIME NULL,
  shift_end TIME NULL,
  effective_from DATE NOT NULL,
  effective_to DATE NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_assignment_dates CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT chk_assignment_shift_pair CHECK (
    (shift_start IS NULL AND shift_end IS NULL)
    OR (shift_start IS NOT NULL AND shift_end IS NOT NULL AND shift_start <> shift_end)
  )
);

-- Prevent duplicate active overlapping assignments for the same employee & brand_process
ALTER TABLE public.employee_assignments
  DROP CONSTRAINT IF EXISTS ex_no_overlapping_active_assignments;
ALTER TABLE public.employee_assignments
  ADD CONSTRAINT ex_no_overlapping_active_assignments
  EXCLUDE USING gist (
    employee_id WITH =,
    brand_process_id WITH =,
    daterange(effective_from, COALESCE(effective_to, '9999-12-31'::date), '[]') WITH &&
  )
  WHERE (is_active = TRUE);

-- -----------------------------------------------------------------------------
-- Table 8: working_rules
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.working_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_process_id UUID NOT NULL UNIQUE REFERENCES public.brand_processes(id) ON DELETE RESTRICT,
  operating_pattern TEXT NOT NULL
    CHECK (operating_pattern IN (
      '365_days',
      'daily_except_holidays',
      'sundays_and_holidays_off',
      'custom'
    )),
  working_days INTEGER[] NOT NULL,
  works_on_public_holidays BOOLEAN NOT NULL DEFAULT FALSE,
  minimum_staff INTEGER NOT NULL CHECK (minimum_staff >= 1),
  weekday_staffing_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  date_staffing_overrides JSONB NOT NULL DEFAULT '[]'::jsonb,
  shift_start TIME NULL,
  shift_end TIME NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_working_days_non_empty CHECK (array_length(working_days, 1) >= 1),
  CONSTRAINT chk_working_days_range CHECK (working_days <@ ARRAY[1,2,3,4,5,6,7]::INTEGER[]),
  CONSTRAINT chk_weekday_overrides_object CHECK (jsonb_typeof(weekday_staffing_overrides) = 'object'),
  CONSTRAINT chk_date_overrides_array CHECK (jsonb_typeof(date_staffing_overrides) = 'array'),
  CONSTRAINT chk_rule_shift_pair CHECK (
    (shift_start IS NULL AND shift_end IS NULL)
    OR (shift_start IS NOT NULL AND shift_end IS NOT NULL AND shift_start <> shift_end)
  )
);

-- -----------------------------------------------------------------------------
-- Table 9: employee_availability
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.employee_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  availability_type TEXT NOT NULL
    CHECK (availability_type IN ('recurring_weekday', 'date_range')),
  weekday SMALLINT NULL CHECK (weekday IS NULL OR weekday BETWEEN 1 AND 7),
  start_date DATE NULL,
  end_date DATE NULL,
  is_available BOOLEAN NOT NULL DEFAULT FALSE,
  is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_availability_fields CHECK (
    (
      availability_type = 'recurring_weekday'
      AND weekday IS NOT NULL
      AND start_date IS NULL
      AND end_date IS NULL
    )
    OR (
      availability_type = 'date_range'
      AND weekday IS NULL
      AND start_date IS NOT NULL
      AND end_date IS NOT NULL
      AND end_date >= start_date
    )
  )
);

-- -----------------------------------------------------------------------------
-- Table 10: leaves
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leaves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  leave_type TEXT NOT NULL
    CHECK (leave_type IN ('planned_leave', 'sick_leave', 'casual_leave', 'comp_off', 'other')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_leaves_dates CHECK (end_date >= start_date)
);

-- Prevent overlapping approved leave records for the same employee
ALTER TABLE public.leaves
  DROP CONSTRAINT IF EXISTS ex_no_overlapping_approved_leaves;
ALTER TABLE public.leaves
  ADD CONSTRAINT ex_no_overlapping_approved_leaves
  EXCLUDE USING gist (
    employee_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  )
  WHERE (status = 'approved');

-- -----------------------------------------------------------------------------
-- Table 11: holidays
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  holiday_date DATE NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT holidays_name_not_blank CHECK (btrim(name) <> '')
);

-- -----------------------------------------------------------------------------
-- Phase 2 preparation tables (schema only; scheduling logic built in Phase 2)
-- -----------------------------------------------------------------------------

-- Table 12: rosters
CREATE TABLE IF NOT EXISTS public.rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year SMALLINT NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'generated', 'published', 'archived')),
  generated_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_rosters_month_year UNIQUE (month, year)
);

-- Table 13: roster_entries
CREATE TABLE IF NOT EXISTS public.roster_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  roster_date DATE NOT NULL,
  work_status TEXT NOT NULL
    CHECK (work_status IN ('working', 'weekly_off', 'leave', 'comp_off', 'holiday_off', 'unavailable')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_roster_entries_emp_date UNIQUE (roster_id, employee_id, roster_date)
);

-- Table 14: roster_allocations
CREATE TABLE IF NOT EXISTS public.roster_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_entry_id UUID NOT NULL REFERENCES public.roster_entries(id) ON DELETE CASCADE,
  employee_assignment_id UUID NULL REFERENCES public.employee_assignments(id) ON DELETE SET NULL,
  brand_process_id UUID NOT NULL REFERENCES public.brand_processes(id) ON DELETE RESTRICT,
  allocation_percentage INTEGER NOT NULL CHECK (allocation_percentage BETWEEN 1 AND 100),
  shift_start TIME NULL,
  shift_end TIME NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Table 15: conflicts
CREATE TABLE IF NOT EXISTS public.conflicts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES public.rosters(id) ON DELETE CASCADE,
  conflict_date DATE NOT NULL,
  employee_id UUID NULL REFERENCES public.employees(id) ON DELETE SET NULL,
  brand_process_id UUID NULL REFERENCES public.brand_processes(id) ON DELETE SET NULL,
  conflict_type TEXT NOT NULL
    CHECK (conflict_type IN (
      'understaffed',
      'leave_coverage_gap',
      'unavailability_violation',
      'weekly_off_violation',
      'overallocation',
      'incompatible_shift',
      'holiday_rule_mismatch',
      'other'
    )),
  severity TEXT NOT NULL DEFAULT 'warning'
    CHECK (severity IN ('info', 'warning', 'critical')),
  description TEXT NOT NULL,
  suggested_resolution TEXT,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'ignored')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- Indexes for foreign keys and commonly filtered columns
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_pods_lead_employee ON public.pods(lead_employee_id);
CREATE INDEX IF NOT EXISTS idx_pods_is_active ON public.pods(is_active);

CREATE INDEX IF NOT EXISTS idx_employees_pod_id ON public.employees(pod_id);
CREATE INDEX IF NOT EXISTS idx_employees_is_active ON public.employees(is_active);
CREATE INDEX IF NOT EXISTS idx_employees_preferred_off ON public.employees(preferred_weekly_off);

CREATE INDEX IF NOT EXISTS idx_brands_is_active ON public.brands(is_active);
CREATE INDEX IF NOT EXISTS idx_processes_is_active ON public.processes(is_active);

CREATE INDEX IF NOT EXISTS idx_brand_processes_brand_id ON public.brand_processes(brand_id);
CREATE INDEX IF NOT EXISTS idx_brand_processes_process_id ON public.brand_processes(process_id);

CREATE INDEX IF NOT EXISTS idx_assignments_employee_id ON public.employee_assignments(employee_id);
CREATE INDEX IF NOT EXISTS idx_assignments_brand_process_id ON public.employee_assignments(brand_process_id);
CREATE INDEX IF NOT EXISTS idx_assignments_is_active ON public.employee_assignments(is_active);
CREATE INDEX IF NOT EXISTS idx_assignments_effective_range ON public.employee_assignments(effective_from, effective_to);

CREATE INDEX IF NOT EXISTS idx_availability_employee_id ON public.employee_availability(employee_id);
CREATE INDEX IF NOT EXISTS idx_availability_type ON public.employee_availability(availability_type);

CREATE INDEX IF NOT EXISTS idx_leaves_employee_id ON public.leaves(employee_id);
CREATE INDEX IF NOT EXISTS idx_leaves_status ON public.leaves(status);
CREATE INDEX IF NOT EXISTS idx_leaves_date_range ON public.leaves(start_date, end_date);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.holidays(holiday_date);

CREATE INDEX IF NOT EXISTS idx_roster_entries_roster_date ON public.roster_entries(roster_id, roster_date);
CREATE INDEX IF NOT EXISTS idx_roster_entries_employee_date ON public.roster_entries(employee_id, roster_date);
CREATE INDEX IF NOT EXISTS idx_roster_allocations_entry ON public.roster_allocations(roster_entry_id);
CREATE INDEX IF NOT EXISTS idx_roster_allocations_bp ON public.roster_allocations(brand_process_id);
CREATE INDEX IF NOT EXISTS idx_conflicts_roster_status ON public.conflicts(roster_id, status);
CREATE INDEX IF NOT EXISTS idx_conflicts_date ON public.conflicts(conflict_date);

-- -----------------------------------------------------------------------------
-- Attach updated_at triggers to all tables
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'profiles',
    'pods',
    'employees',
    'brands',
    'processes',
    'brand_processes',
    'employee_assignments',
    'working_rules',
    'employee_availability',
    'leaves',
    'holidays',
    'rosters',
    'roster_entries',
    'roster_allocations',
    'conflicts'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END;
$$;


-- =============================================================================
-- Smart Roster Management System â€” Phase 1 RLS & Integrity Triggers
-- File: 0002_rls_and_triggers.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper: check if the current authenticated user is an operations_manager
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_operations_manager()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'operations_manager'
  );
$$;

-- -----------------------------------------------------------------------------
-- Auto-create profile row when a new auth.users row is created.
-- Defaults to 'viewer' for security so self-signups cannot automatically gain
-- operations_manager privileges. Promote the demo operations manager via SQL
-- (see README.md).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    'viewer'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Integrity check: pod lead must be an active employee belonging to that pod
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_pod_lead()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  emp RECORD;
BEGIN
  IF NEW.lead_employee_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id, pod_id, is_active INTO emp
  FROM public.employees
  WHERE id = NEW.lead_employee_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assigned pod lead does not exist.';
  END IF;

  IF emp.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Pod lead must be an active employee.';
  END IF;

  IF emp.pod_id <> NEW.id THEN
    RAISE EXCEPTION 'Pod lead must belong to the same pod.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_pod_lead ON public.pods;
CREATE CONSTRAINT TRIGGER trg_validate_pod_lead
  AFTER INSERT OR UPDATE OF lead_employee_id ON public.pods
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.validate_pod_lead();

-- Prevent deactivating or moving an employee who is currently an active pod lead
CREATE OR REPLACE FUNCTION public.protect_pod_lead_employee()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  lead_pod_name TEXT;
BEGIN
  IF (OLD.is_active = TRUE AND NEW.is_active = FALSE) OR (OLD.pod_id <> NEW.pod_id) THEN
    SELECT name INTO lead_pod_name
    FROM public.pods
    WHERE lead_employee_id = OLD.id AND is_active = TRUE
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'Cannot move or deactivate employee while they are the assigned lead of pod "%". Reassign the pod lead first.', lead_pod_name;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_pod_lead_employee ON public.employees;
CREATE TRIGGER trg_protect_pod_lead_employee
  BEFORE UPDATE OF is_active, pod_id ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.protect_pod_lead_employee();

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS) on all 15 tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_processes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.working_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roster_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conflicts ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view their own profile; operations managers can view all.
-- Role changes are restricted to privileged DB admin / service role (not client self-update).
DROP POLICY IF EXISTS "profiles_select_own_or_manager" ON public.profiles;
CREATE POLICY "profiles_select_own_or_manager"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_operations_manager());

DROP POLICY IF EXISTS "profiles_update_own_name" ON public.profiles;
CREATE POLICY "profiles_update_own_name"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()));

-- Operational & Phase 2 tables: full access restricted to operations_manager role
DO $$
DECLARE
  t TEXT;
  ops_tables TEXT[] := ARRAY[
    'pods',
    'employees',
    'brands',
    'processes',
    'brand_processes',
    'employee_assignments',
    'working_rules',
    'employee_availability',
    'leaves',
    'holidays',
    'rosters',
    'roster_entries',
    'roster_allocations',
    'conflicts'
  ];
BEGIN
  FOREACH t IN ARRAY ops_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_ops_manager_all" ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_ops_manager_all" ON public.%I FOR ALL TO authenticated USING (public.is_operations_manager()) WITH CHECK (public.is_operations_manager());',
      t, t
    );
  END LOOP;
END;
$$;


-- =============================================================================
-- Smart Roster Management System â€” Idempotent Sample Dataset
-- File: supabase/seed.sql
--
-- Demo Month: January 2027 (with active leaves also spanning 2026-12-24)
-- Weekday numbering convention (ISO-8601): 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun
--
-- Distribution summary:
--   - 4 Operational Pods (Pod Alpha, Pod Beta, Pod Gamma, Pod Delta)
--   - 32 Active Employees (8 per pod; 4 Pod Leads included inside the 32)
--   - 4 Process Types (CS, ACC, NDR, RET)
--   - 25 Active D2C Brands:
--       * 20 Single-Resource Brands (80%) -> EMP001..EMP020 (1 dedicated employee each)
--       *  3 Two-Resource Brands          -> EMP021..EMP026 (2 employees each)
--       *  2 Three-Resource Brands        -> EMP027..EMP032 (3 employees each)
--   - Cross-brand backup assignments exist ONLY among the 5 multi-resource brands
--     so the 20 single-resource brands remain strictly 1 distinct employee each.
--
-- This script is fully repeatable / idempotent (safe to re-run without duplicates).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Operational Pods (insert first without lead_employee_id to satisfy FK order)
-- -----------------------------------------------------------------------------
INSERT INTO public.pods (pod_code, name, description, is_active) VALUES
  ('POD-ALPHA', 'Pod Alpha', 'Apparel, beauty, and personal care D2C brands.', TRUE),
  ('POD-BETA',  'Pod Beta',  'Home, kitchen, wellness, and lifestyle D2C brands.', TRUE),
  ('POD-GAMMA', 'Pod Gamma', 'Electronics, accessories, and specialty D2C brands.', TRUE),
  ('POD-DELTA', 'Pod Delta', 'Food, fitness, and high-volume multi-resource brands.', TRUE)
ON CONFLICT (pod_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 2. Processes (4 default operational processes)
-- -----------------------------------------------------------------------------
INSERT INTO public.processes (process_code, name, description, is_active) VALUES
  ('CS',  'Customer Support',               'Inbound voice, chat, email, and ticket resolution.', TRUE),
  ('ACC', 'Abandoned Cart Conversions',     'Outbound follow-ups to recover incomplete checkouts.', TRUE),
  ('NDR', 'Non-Delivery Report Management', 'Courier exception handling and delivery re-attempts.', TRUE),
  ('RET', 'Customer Retention',             'Repeat-order outreach, feedback loops, and win-back campaigns.', TRUE)
ON CONFLICT (process_code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 3. Employees (32 fictional employees, 8 per pod, 4 pod leads included)
-- -----------------------------------------------------------------------------
WITH emp_seed (
  employee_code, full_name, email, phone, designation, pod_code,
  joining_date, preferred_weekly_off, weekly_offs_per_week, notes
) AS (
  VALUES
    -- Pod Alpha (EMP001â€“EMP008)
    ('EMP001', 'Aarav Mehta',       'aarav.mehta@smartroster.demo',       '+91-9800000001', 'Pod Lead',                    'POD-ALPHA', '2024-01-15'::date, 7, 1, 'Leads Pod Alpha. Dedicated manager for UrbanWear.'),
    ('EMP002', 'Priya Nair',        'priya.nair@smartroster.demo',        '+91-9800000002', 'Senior Operations Associate', 'POD-ALPHA', '2024-02-10'::date, 6, 1, 'Experienced across CS and ACC.'),
    ('EMP003', 'Rohan Kulkarni',    'rohan.kulkarni@smartroster.demo',    '+91-9800000003', 'Operations Associate',        'POD-ALPHA', '2024-03-05'::date, 7, 1, 'Handles FitFuel end-to-end.'),
    ('EMP004', 'Ananya Iyer',       'ananya.iyer@smartroster.demo',       '+91-9800000004', 'Operations Associate',        'POD-ALPHA', '2024-04-01'::date, 2, 1, 'Prefers Tuesday weekly off.'),
    ('EMP005', 'Vikram Joshi',      'vikram.joshi@smartroster.demo',      '+91-9800000005', 'Operations Associate',        'POD-ALPHA', '2024-05-12'::date, 3, 1, 'Handles TrendCart operations.'),
    ('EMP006', 'Meera Menon',       'meera.menon@smartroster.demo',       '+91-9800000006', 'Senior Operations Associate', 'POD-ALPHA', '2024-06-18'::date, 7, 2, 'Two weekly offs approved per policy.'),
    ('EMP007', 'Siddharth Rao',     'siddharth.rao@smartroster.demo',     '+91-9800000007', 'Operations Associate',        'POD-ALPHA', '2024-07-01'::date, 4, 1, 'Dedicated StyleHub associate.'),
    ('EMP008', 'Kavya Reddy',       'kavya.reddy@smartroster.demo',       '+91-9800000008', 'Operations Associate',        'POD-ALPHA', '2024-08-20'::date, 1, 1, 'Dedicated FreshBasket associate.'),

    -- Pod Beta (EMP009â€“EMP016)
    ('EMP009', 'Ishaan Verma',      'ishaan.verma@smartroster.demo',      '+91-9800000009', 'Pod Lead',                    'POD-BETA',  '2024-01-20'::date, 7, 1, 'Leads Pod Beta. Manages LuxeCare.'),
    ('EMP010', 'Neha Kapoor',       'neha.kapoor@smartroster.demo',       '+91-9800000010', 'Senior Operations Associate', 'POD-BETA',  '2024-02-14'::date, 6, 1, 'Dedicated TechNest associate.'),
    ('EMP011', 'Arjun Desai',       'arjun.desai@smartroster.demo',       '+91-9800000011', 'Operations Associate',        'POD-BETA',  '2024-03-11'::date, 7, 1, 'Dedicated CraftAura associate.'),
    ('EMP012', 'Sneha Chatterjee',  'sneha.chatterjee@smartroster.demo',  '+91-9800000012', 'Operations Associate',        'POD-BETA',  '2024-04-22'::date, 5, 1, 'Dedicated BloomBox associate.'),
    ('EMP013', 'Karan Malhotra',    'karan.malhotra@smartroster.demo',    '+91-9800000013', 'Operations Associate',        'POD-BETA',  '2024-05-03'::date, 2, 1, 'Dedicated SwiftBite associate.'),
    ('EMP014', 'Divya Bansal',      'divya.bansal@smartroster.demo',      '+91-9800000014', 'Operations Associate',        'POD-BETA',  '2024-06-09'::date, 7, 1, 'Dedicated ZenPaws associate.'),
    ('EMP015', 'Nikhil Gupta',      'nikhil.gupta@smartroster.demo',      '+91-9800000015', 'Operations Associate',        'POD-BETA',  '2024-07-15'::date, 3, 1, 'Dedicated ThreadLine associate.'),
    ('EMP016', 'Pooja Sharma',      'pooja.sharma@smartroster.demo',      '+91-9800000016', 'Senior Operations Associate', 'POD-BETA',  '2024-08-01'::date, 6, 2, 'Two weekly offs per contract.'),

    -- Pod Gamma (EMP017â€“EMP024)
    ('EMP017', 'Rahul Sharma',      'rahul.sharma@smartroster.demo',      '+91-9800000017', 'Pod Lead',                    'POD-GAMMA', '2024-01-10'::date, 7, 1, 'Leads Pod Gamma. Handles AeroFit multi-process.'),
    ('EMP018', 'Ritu Agarwal',      'ritu.agarwal@smartroster.demo',      '+91-9800000018', 'Operations Associate',        'POD-GAMMA', '2024-02-28'::date, 4, 1, 'Dedicated SunSpice associate.'),
    ('EMP019', 'Manish Tiwari',     'manish.tiwari@smartroster.demo',     '+91-9800000019', 'Operations Associate',        'POD-GAMMA', '2024-03-19'::date, 7, 1, 'Dedicated TerraBrew associate.'),
    ('EMP020', 'Shreya Bose',       'shreya.bose@smartroster.demo',       '+91-9800000020', 'Operations Associate',        'POD-GAMMA', '2024-04-15'::date, 1, 1, 'Dedicated CrispKicks associate.'),
    ('EMP021', 'Aditya Sengupta',   'aditya.sengupta@smartroster.demo',   '+91-9800000021', 'Senior Operations Associate', 'POD-GAMMA', '2024-05-21'::date, 7, 1, 'CloudWear primary resource.'),
    ('EMP022', 'Tanvi Kulkarni',    'tanvi.kulkarni@smartroster.demo',    '+91-9800000022', 'Operations Associate',        'POD-GAMMA', '2024-06-11'::date, 2, 1, 'CloudWear & PeakGear cross-brand backup.'),
    ('EMP023', 'Harsh Patel',       'harsh.patel@smartroster.demo',       '+91-9800000023', 'Operations Associate',        'POD-GAMMA', '2024-07-08'::date, 6, 1, 'VelvetHome primary CS & ACC.'),
    ('EMP024', 'Nandini Rao',       'nandini.rao@smartroster.demo',       '+91-9800000024', 'Operations Associate',        'POD-GAMMA', '2024-08-14'::date, 3, 1, 'VelvetHome & NovaBeauty backup.'),

    -- Pod Delta (EMP025â€“EMP032)
    ('EMP025', 'Suresh Krishnan',   'suresh.krishnan@smartroster.demo',   '+91-9800000025', 'Pod Lead',                    'POD-DELTA', '2024-01-08'::date, 7, 1, 'Leads Pod Delta. Oversees high-volume brands.'),
    ('EMP026', 'Bhavna Jain',       'bhavna.jain@smartroster.demo',       '+91-9800000026', 'Senior Operations Associate', 'POD-DELTA', '2024-02-05'::date, 4, 1, 'BrightLeaf primary & NovaBeauty backup.'),
    ('EMP027', 'Devansh Mishra',    'devansh.mishra@smartroster.demo',    '+91-9800000027', 'Senior Operations Associate', 'POD-DELTA', '2024-03-02'::date, 7, 1, 'PeakGear CS anchor.'),
    ('EMP028', 'Ritika Saxena',     'ritika.saxena@smartroster.demo',     '+91-9800000028', 'Operations Associate',        'POD-DELTA', '2024-04-09'::date, 6, 1, 'PeakGear CS & ACC specialist.'),
    ('EMP029', 'Akash Yadav',       'akash.yadav@smartroster.demo',       '+91-9800000029', 'Operations Associate',        'POD-DELTA', '2024-05-16'::date, 2, 1, 'PeakGear Retention & VelvetHome backup.'),
    ('EMP030', 'Simran Kaur',       'simran.kaur@smartroster.demo',       '+91-9800000030', 'Senior Operations Associate', 'POD-DELTA', '2024-06-24'::date, 7, 1, 'NovaBeauty lead CS resource.'),
    ('EMP031', 'Gaurav Bhatia',     'gaurav.bhatia@smartroster.demo',     '+91-9800000031', 'Operations Associate',        'POD-DELTA', '2024-07-19'::date, 3, 1, 'NovaBeauty CS & ACC specialist.'),
    ('EMP032', 'Isha Choudhary',    'isha.choudhary@smartroster.demo',    '+91-9800000032', 'Operations Associate',        'POD-DELTA', '2024-08-27'::date, 5, 1, 'NovaBeauty NDR & BrightLeaf backup.')
)
INSERT INTO public.employees (
  employee_code, full_name, email, phone, designation, pod_id,
  joining_date, preferred_weekly_off, weekly_offs_per_week, is_active, notes
)
SELECT
  s.employee_code, s.full_name, s.email, s.phone, s.designation, p.id,
  s.joining_date, s.preferred_weekly_off, s.weekly_offs_per_week, TRUE, s.notes
FROM emp_seed s
JOIN public.pods p ON p.pod_code = s.pod_code
ON CONFLICT (employee_code) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  designation = EXCLUDED.designation,
  pod_id = EXCLUDED.pod_id,
  joining_date = EXCLUDED.joining_date,
  preferred_weekly_off = EXCLUDED.preferred_weekly_off,
  weekly_offs_per_week = EXCLUDED.weekly_offs_per_week,
  is_active = EXCLUDED.is_active,
  notes = EXCLUDED.notes;

-- Assign the 4 pod leads
UPDATE public.pods p
SET lead_employee_id = e.id
FROM public.employees e
WHERE (p.pod_code = 'POD-ALPHA' AND e.employee_code = 'EMP001')
   OR (p.pod_code = 'POD-BETA'  AND e.employee_code = 'EMP009')
   OR (p.pod_code = 'POD-GAMMA' AND e.employee_code = 'EMP017')
   OR (p.pod_code = 'POD-DELTA' AND e.employee_code = 'EMP025');

-- -----------------------------------------------------------------------------
-- 4. Brands (25 fictional D2C brands)
-- -----------------------------------------------------------------------------
INSERT INTO public.brands (brand_code, name, industry, description, is_active) VALUES
  -- 20 Single-resource brands (80%)
  ('BRD001', 'UrbanWear',    'Fashion & Apparel',       'Contemporary streetwear and casual basics.', TRUE),
  ('BRD002', 'GlowSkin',     'Skincare & Beauty',       'Dermatologist-tested everyday skincare.', TRUE),
  ('BRD003', 'FitFuel',      'Health & Nutrition',      'Plant-based protein and workout nutrition.', TRUE),
  ('BRD004', 'PureLiving',   'Home & Living',           'Minimalist organic home essentials.', TRUE),
  ('BRD005', 'TrendCart',    'Fashion Accessories',     'Fast-moving seasonal accessories and bags.', TRUE),
  ('BRD006', 'EcoNest',      'Sustainable Home',        'Zero-waste kitchen and household products.', TRUE),
  ('BRD007', 'StyleHub',     'Fashion & Apparel',       'Curated ethnic and fusion apparel.', TRUE),
  ('BRD008', 'FreshBasket',  'Grocery & Organics',      'Farm-fresh pantry staples and produce boxes.', TRUE),
  ('BRD009', 'LuxeCare',     'Personal Care',           'Botanical bath, body, and grooming kits.', TRUE),
  ('BRD010', 'TechNest',     'Consumer Electronics',    'Smart desk gear and mobile accessories.', TRUE),
  ('BRD011', 'CraftAura',    'Artisan Decor',           'Handcrafted home accents and ceramics.', TRUE),
  ('BRD012', 'BloomBox',     'Gifting & Floral',        'Subscription bouquets and curated gift boxes.', TRUE),
  ('BRD013', 'SwiftBite',    'Snacks & Beverages',      'Healthy ready-to-eat snacks and mixes.', TRUE),
  ('BRD014', 'ZenPaws',      'Pet Care',                'Natural pet nutrition and grooming supplies.', TRUE),
  ('BRD015', 'ThreadLine',   'Fashion & Apparel',       'Tailored everyday menswear essentials.', TRUE),
  ('BRD016', 'VedaRoots',    'Ayurvedic Wellness',      'Traditional herbal supplements and teas.', TRUE),
  ('BRD017', 'AeroFit',      'Activewear',              'Breathable gym and running apparel.', TRUE),
  ('BRD018', 'SunSpice',     'Gourmet Food',            'Single-origin spices and artisanal sauces.', TRUE),
  ('BRD019', 'TerraBrew',    'Coffee & Tea',            'Small-batch roasted coffee and loose-leaf tea.', TRUE),
  ('BRD020', 'CrispKicks',   'Footwear',                'Lightweight sneakers and everyday footwear.', TRUE),
  -- 3 Two-resource brands
  ('BRD021', 'CloudWear',    'Athleisure & Apparel',    'High-volume comfortwear requiring dual coverage.', TRUE),
  ('BRD022', 'VelvetHome',   'Luxury Bedding',          'Premium linens and bedroom essentials.', TRUE),
  ('BRD023', 'BrightLeaf',   'Clean Beauty',            'Refillable clean skincare and haircare line.', TRUE),
  -- 2 Three-resource brands
  ('BRD024', 'PeakGear',     'Outdoor & Electronics',   'Flagship outdoor tech gear with 3-person pod.', TRUE),
  ('BRD025', 'NovaBeauty',   'Cosmetics & Skincare',    'Flagship high-order-volume beauty D2C brand.', TRUE)
ON CONFLICT (brand_code) DO UPDATE SET
  name = EXCLUDED.name,
  industry = EXCLUDED.industry,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- -----------------------------------------------------------------------------
-- 5. Brand-Process mappings
-- -----------------------------------------------------------------------------
WITH bp_seed (brand_code, process_code) AS (
  VALUES
    -- Single-resource brands (each with 2â€“3 processes)
    ('BRD001', 'CS'), ('BRD001', 'ACC'), ('BRD001', 'NDR'),
    ('BRD002', 'CS'), ('BRD002', 'ACC'),
    ('BRD003', 'CS'), ('BRD003', 'RET'),
    ('BRD004', 'CS'), ('BRD004', 'NDR'),
    ('BRD005', 'CS'), ('BRD005', 'ACC'), ('BRD005', 'NDR'),
    ('BRD006', 'CS'), ('BRD006', 'NDR'),
    ('BRD007', 'CS'), ('BRD007', 'ACC'),
    ('BRD008', 'CS'), ('BRD008', 'NDR'), ('BRD008', 'RET'),
    ('BRD009', 'CS'), ('BRD009', 'ACC'),
    ('BRD010', 'CS'), ('BRD010', 'NDR'),
    ('BRD011', 'CS'), ('BRD011', 'RET'),
    ('BRD012', 'CS'), ('BRD012', 'ACC'),
    ('BRD013', 'CS'), ('BRD013', 'RET'),
    ('BRD014', 'CS'), ('BRD014', 'ACC'),
    ('BRD015', 'CS'), ('BRD015', 'NDR'),
    ('BRD016', 'CS'), ('BRD016', 'RET'),
    ('BRD017', 'CS'), ('BRD017', 'ACC'), ('BRD017', 'NDR'),
    ('BRD018', 'CS'), ('BRD018', 'NDR'),
    ('BRD019', 'CS'), ('BRD019', 'RET'),
    ('BRD020', 'CS'), ('BRD020', 'ACC'), ('BRD020', 'NDR'),
    -- Two-resource brands
    ('BRD021', 'CS'), ('BRD021', 'ACC'), ('BRD021', 'NDR'),
    ('BRD022', 'CS'), ('BRD022', 'ACC'), ('BRD022', 'RET'),
    ('BRD023', 'CS'), ('BRD023', 'NDR'), ('BRD023', 'RET'),
    -- Three-resource brands
    ('BRD024', 'CS'), ('BRD024', 'ACC'), ('BRD024', 'NDR'), ('BRD024', 'RET'),
    ('BRD025', 'CS'), ('BRD025', 'ACC'), ('BRD025', 'NDR'), ('BRD025', 'RET')
)
INSERT INTO public.brand_processes (brand_id, process_id, is_active)
SELECT b.id, p.id, TRUE
FROM bp_seed s
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
ON CONFLICT (brand_id, process_id) DO UPDATE SET is_active = TRUE;

-- -----------------------------------------------------------------------------
-- 6. Working Rules (diverse operating patterns + weekday/date overrides)
-- -----------------------------------------------------------------------------
WITH wr_seed (
  brand_code, process_code, operating_pattern, working_days,
  works_on_public_holidays, minimum_staff, weekday_overrides, date_overrides,
  shift_start, shift_end
) AS (
  VALUES
    -- Single-resource brands (examples covering all 4 operating patterns)
    ('BRD001', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD001', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD001', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD002', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD002', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD003', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD003', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD004', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD004', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD005', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD005', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD005', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD006', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD006', 'NDR', 'custom',                   ARRAY[1,3,4,5,6],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD007', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD007', 'ACC', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD008', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '08:00'::time, '17:00'::time),
    ('BRD008', 'NDR', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD008', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD009', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD009', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD010', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD010', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD011', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '19:00'::time),
    ('BRD011', 'RET', 'custom',                   ARRAY[1,2,4,5],       FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD012', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD012', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD013', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD013', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD014', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD014', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD015', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:30'::time, '18:30'::time),
    ('BRD015', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD016', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD016', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD017', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD017', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD017', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD018', 'CS',  'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD018', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD019', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD019', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD020', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD020', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD020', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    -- Two-resource brands (including minimum_staff = 2 scenario on BRD021 CS)
    ('BRD021', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD021', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD021', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD022', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  1, '{"1": 2, "6": 2}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD022', 'ACC', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD022', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD023', 'CS',  'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{"1": 2}'::jsonb, '[]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD023', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD023', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    -- Three-resource brands (high-volume multi-staff requirements + weekday & date overrides)
    ('BRD024', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{"1": 3, "7": 2}'::jsonb, '[{"date": "2027-01-15", "minimum_staff": 3, "reason": "Mid-month sale peak"}]'::jsonb, '08:00'::time, '17:00'::time),
    ('BRD024', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD024', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD024', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),

    ('BRD025', 'CS',  '365_days',                 ARRAY[1,2,3,4,5,6,7], TRUE,  2, '{"1": 3, "5": 3}'::jsonb, '[{"date": "2027-01-26", "minimum_staff": 3, "reason": "Republic Day flash sale"}]'::jsonb, '09:00'::time, '18:00'::time),
    ('BRD025', 'ACC', 'daily_except_holidays',    ARRAY[1,2,3,4,5,6,7], FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD025', 'NDR', 'sundays_and_holidays_off', ARRAY[1,2,3,4,5,6],   FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time),
    ('BRD025', 'RET', 'custom',                   ARRAY[1,2,3,4,5],     FALSE, 1, '{}'::jsonb, '[]'::jsonb, '10:00'::time, '18:00'::time)
)
INSERT INTO public.working_rules (
  brand_process_id, operating_pattern, working_days, works_on_public_holidays,
  minimum_staff, weekday_staffing_overrides, date_staffing_overrides,
  shift_start, shift_end
)
SELECT
  bp.id, s.operating_pattern, s.working_days, s.works_on_public_holidays,
  s.minimum_staff, s.weekday_overrides, s.date_overrides,
  s.shift_start, s.shift_end
FROM wr_seed s
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
JOIN public.brand_processes bp ON bp.brand_id = b.id AND bp.process_id = p.id
ON CONFLICT (brand_process_id) DO UPDATE SET
  operating_pattern = EXCLUDED.operating_pattern,
  working_days = EXCLUDED.working_days,
  works_on_public_holidays = EXCLUDED.works_on_public_holidays,
  minimum_staff = EXCLUDED.minimum_staff,
  weekday_staffing_overrides = EXCLUDED.weekday_staffing_overrides,
  date_staffing_overrides = EXCLUDED.date_staffing_overrides,
  shift_start = EXCLUDED.shift_start,
  shift_end = EXCLUDED.shift_end;

-- -----------------------------------------------------------------------------
-- 7. Employee Resource Assignments
--    Safe idempotent insert: skips any row that already matches (employee, bp, active)
-- -----------------------------------------------------------------------------
WITH asgn_seed (
  employee_code, brand_code, process_code, assignment_type,
  allocation_percentage, shift_start, shift_end, effective_from
) AS (
  VALUES
    -- 20 Single-resource brands: EMP001..EMP020 each dedicated to BRD001..BRD020
    ('EMP001', 'BRD001', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP001', 'BRD001', 'ACC', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP001', 'BRD001', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP002', 'BRD002', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP002', 'BRD002', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP003', 'BRD003', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP003', 'BRD003', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP004', 'BRD004', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP004', 'BRD004', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP005', 'BRD005', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP005', 'BRD005', 'ACC', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP005', 'BRD005', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP006', 'BRD006', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP006', 'BRD006', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP007', 'BRD007', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP007', 'BRD007', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP008', 'BRD008', 'CS',  'primary', 50, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP008', 'BRD008', 'NDR', 'primary', 25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP008', 'BRD008', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP009', 'BRD009', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP009', 'BRD009', 'ACC', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP010', 'BRD010', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP010', 'BRD010', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP011', 'BRD011', 'CS',  'primary', 75, '10:00'::time, '19:00'::time, '2026-01-01'::date),
    ('EMP011', 'BRD011', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP012', 'BRD012', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP012', 'BRD012', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP013', 'BRD013', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP013', 'BRD013', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP014', 'BRD014', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP014', 'BRD014', 'ACC', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP015', 'BRD015', 'CS',  'primary', 70, '09:30'::time, '18:30'::time, '2026-01-01'::date),
    ('EMP015', 'BRD015', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP016', 'BRD016', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP016', 'BRD016', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Rahul Sharma manages 3 processes on AeroFit
    ('EMP017', 'BRD017', 'CS',  'primary', 50, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP017', 'BRD017', 'ACC', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP017', 'BRD017', 'NDR', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP018', 'BRD018', 'CS',  'primary', 70, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP018', 'BRD018', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP019', 'BRD019', 'CS',  'primary', 75, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP019', 'BRD019', 'RET', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    ('EMP020', 'BRD020', 'CS',  'primary', 55, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP020', 'BRD020', 'ACC', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP020', 'BRD020', 'NDR', 'primary', 20, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD021 (CloudWear): CS requires min 2 staff; only EMP021 & EMP022 assigned
    ('EMP021', 'BRD021', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP021', 'BRD021', 'ACC', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP022', 'BRD021', 'CS',  'primary', 50, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP022', 'BRD021', 'NDR', 'primary', 25, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD022 (VelvetHome)
    ('EMP023', 'BRD022', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP023', 'BRD022', 'RET', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD022', 'CS',  'backup',  30, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD022', 'ACC', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Two-resource brand BRD023 (BrightLeaf)
    ('EMP025', 'BRD023', 'CS',  'primary', 65, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP025', 'BRD023', 'RET', 'primary', 35, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD023', 'CS',  'backup',  35, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD023', 'NDR', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Three-resource brand BRD024 (PeakGear)
    ('EMP027', 'BRD024', 'CS',  'primary', 75, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP027', 'BRD024', 'NDR', 'backup',  25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP028', 'BRD024', 'CS',  'primary', 60, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP028', 'BRD024', 'ACC', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD024', 'RET', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD024', 'NDR', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Three-resource brand BRD025 (NovaBeauty)
    ('EMP030', 'BRD025', 'CS',  'primary', 80, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP030', 'BRD025', 'ACC', 'backup',  20, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP031', 'BRD025', 'CS',  'primary', 60, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP031', 'BRD025', 'ACC', 'primary', 40, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD025', 'NDR', 'primary', 45, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD025', 'RET', 'primary', 30, '10:00'::time, '18:00'::time, '2026-01-01'::date),

    -- Cross-brand backup assignments strictly within multi-resource brands
    -- (Preserves exact 20 single-resource / 5 multi-resource = 80% distribution)
    ('EMP022', 'BRD024', 'CS',  'backup',  25, '08:00'::time, '17:00'::time, '2026-01-01'::date),
    ('EMP024', 'BRD025', 'RET', 'backup',  25, '10:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP026', 'BRD025', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP029', 'BRD022', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date),
    ('EMP032', 'BRD023', 'CS',  'backup',  25, '09:00'::time, '18:00'::time, '2026-01-01'::date)
)
INSERT INTO public.employee_assignments (
  employee_id, brand_process_id, assignment_type, allocation_percentage,
  shift_start, shift_end, effective_from, is_active
)
SELECT
  e.id, bp.id, s.assignment_type, s.allocation_percentage,
  s.shift_start, s.shift_end, s.effective_from, TRUE
FROM asgn_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
JOIN public.brands b ON b.brand_code = s.brand_code
JOIN public.processes p ON p.process_code = s.process_code
JOIN public.brand_processes bp ON bp.brand_id = b.id AND bp.process_id = p.id
WHERE NOT EXISTS (
  SELECT 1
  FROM public.employee_assignments ea
  WHERE ea.employee_id = e.id
    AND ea.brand_process_id = bp.id
    AND ea.is_active = TRUE
);

-- -----------------------------------------------------------------------------
-- 8. Employee Availability (recurring mandatory/preferred + specific dates)
-- -----------------------------------------------------------------------------
WITH avail_seed (
  employee_code, availability_type, weekday, start_date, end_date,
  is_available, is_mandatory, reason
) AS (
  VALUES
    ('EMP001', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Mandatory weekly off entitlement on Sunday'),
    ('EMP004', 'recurring_weekday', 2,    NULL::date,         NULL::date,         FALSE, TRUE,  'Recurring Tuesday unavailability for academic class'),
    ('EMP006', 'recurring_weekday', 6,    NULL::date,         NULL::date,         FALSE, TRUE,  'Two weekly offs per policy (Sat & Sun)'),
    ('EMP006', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Two weekly offs per policy (Sat & Sun)'),
    ('EMP016', 'recurring_weekday', 6,    NULL::date,         NULL::date,         FALSE, FALSE, 'Prefers Saturdays off when coverage permits'),
    ('EMP022', 'date_range',        NULL, '2027-01-22'::date, '2027-01-23'::date, FALSE, TRUE,  'Scheduled medical appointment and recovery'),
    ('EMP027', 'date_range',        NULL, '2027-01-14'::date, '2027-01-15'::date, FALSE, TRUE,  'Unavailable during PeakGear sale peak (intentional conflict scenario)'),
    ('EMP030', 'recurring_weekday', 7,    NULL::date,         NULL::date,         FALSE, TRUE,  'Mandatory Sunday off entitlement')
)
INSERT INTO public.employee_availability (
  employee_id, availability_type, weekday, start_date, end_date,
  is_available, is_mandatory, reason
)
SELECT
  e.id, s.availability_type, s.weekday, s.start_date, s.end_date,
  s.is_available, s.is_mandatory, s.reason
FROM avail_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
WHERE NOT EXISTS (
  SELECT 1
  FROM public.employee_availability ea
  WHERE ea.employee_id = e.id
    AND ea.availability_type = s.availability_type
    AND ea.weekday IS NOT DISTINCT FROM s.weekday
    AND ea.start_date IS NOT DISTINCT FROM s.start_date
    AND ea.end_date IS NOT DISTINCT FROM s.end_date
);

-- -----------------------------------------------------------------------------
-- 9. Employee Leaves (includes active today 2026-12-24 & January 2027 conflicts)
-- -----------------------------------------------------------------------------
WITH leave_seed (employee_code, leave_type, start_date, end_date, reason, status) AS (
  VALUES
    -- Active approved leaves spanning 2026-12-24 (demo assessment date)
    ('EMP005', 'sick_leave',    '2026-12-24'::date, '2026-12-25'::date, 'Viral fever recovery', 'approved'),
    ('EMP014', 'planned_leave', '2026-12-23'::date, '2026-12-26'::date, 'Year-end family travel', 'approved'),

    -- Intentional Phase 2 coverage shortage scenarios in January 2027:
    -- 1. EMP001 (only employee on BRD001 UrbanWear 365-day CS)
    ('EMP001', 'planned_leave', '2027-01-18'::date, '2027-01-20'::date, 'Annual family trip', 'approved'),
    -- 2. EMP021 (CloudWear CS requires min_staff = 2, only EMP021 & EMP022 assigned)
    ('EMP021', 'planned_leave', '2027-01-11'::date, '2027-01-13'::date, 'Personal commitment', 'approved'),
    -- 3. EMP031 (NovaBeauty CS requires 3 on Fri 2027-01-15)
    ('EMP031', 'comp_off',      '2027-01-15'::date, '2027-01-15'::date, 'Comp-off for working Christmas holiday', 'approved'),

    -- Additional approved comp-off & planned leave
    ('EMP008', 'comp_off',      '2027-01-05'::date, '2027-01-05'::date, 'Comp-off for New Year Day shift', 'approved'),
    ('EMP012', 'casual_leave',  '2027-01-29'::date, '2027-01-29'::date, 'Bank and documentation work', 'approved'),

    -- Pending leave requests (not mandatory unavailability until approved)
    ('EMP003', 'planned_leave', '2027-01-25'::date, '2027-01-27'::date, 'Long weekend travel request', 'pending'),
    ('EMP028', 'casual_leave',  '2027-01-19'::date, '2027-01-19'::date, 'Family function', 'pending'),
    ('EMP017', 'planned_leave', '2027-02-04'::date, '2027-02-06'::date, 'Outstation wedding', 'pending'),

    -- Rejected & cancelled examples
    ('EMP022', 'casual_leave',  '2027-01-12'::date, '2027-01-12'::date, 'Overlaps with EMP021 leave on CloudWear', 'rejected'),
    ('EMP010', 'sick_leave',    '2026-12-10'::date, '2026-12-10'::date, 'Cancelled by manager after shift swap', 'cancelled')
)
INSERT INTO public.leaves (employee_id, leave_type, start_date, end_date, reason, status)
SELECT e.id, s.leave_type, s.start_date, s.end_date, s.reason, s.status
FROM leave_seed s
JOIN public.employees e ON e.employee_code = s.employee_code
WHERE NOT EXISTS (
  SELECT 1
  FROM public.leaves l
  WHERE l.employee_id = e.id
    AND l.start_date = s.start_date
    AND l.end_date = s.end_date
    AND l.leave_type = s.leave_type
);

-- -----------------------------------------------------------------------------
-- 10. Public Holidays (illustrative 2026â€“2027 calendar, demo month January 2027)
-- -----------------------------------------------------------------------------
INSERT INTO public.holidays (name, holiday_date, description) VALUES
  ('Christmas Day',        '2026-12-25', 'Public holiday. 365-day brands continue operating.'),
  ('New Year''s Day',      '2027-01-01', 'Demo month holiday. Closed for holiday-observing processes.'),
  ('Makar Sankranti',      '2027-01-14', 'Regional festival (illustrative demo holiday).'),
  ('Republic Day',         '2027-01-26', 'National public holiday (illustrative demo holiday).'),
  ('Holi',                 '2027-03-22', 'Festival of colors (illustrative demo holiday).'),
  ('Independence Day',     '2027-08-15', 'National public holiday.'),
  ('Gandhi Jayanti',       '2027-10-02', 'National public holiday.'),
  ('Diwali',               '2027-10-29', 'Festival of lights (illustrative demo holiday).')
ON CONFLICT (holiday_date) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description;

COMMIT;


-- Grant operations_manager role to demo account
INSERT INTO public.profiles (id, full_name, role)
SELECT id, 'Demo Operations Manager', 'operations_manager'
FROM auth.users
WHERE email = 'manager@gmail.com'
ON CONFLICT (id) DO UPDATE
SET role = 'operations_manager', full_name = 'Demo Operations Manager';
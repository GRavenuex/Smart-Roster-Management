-- =============================================================================
-- Smart Roster Management System — Phase 1 Schema Migration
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

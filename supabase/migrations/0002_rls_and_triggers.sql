-- =============================================================================
-- Smart Roster Management System — Phase 1 RLS & Integrity Triggers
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

-- -----------------------------------------------------------------------------
-- Explicit table & function grants for the authenticated role
-- (Required on newer Supabase projects where default grants are restricted;
--  row-level access remains strictly enforced by the RLS policies above.)
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_operations_manager() TO authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.pods,
  public.employees,
  public.brands,
  public.processes,
  public.brand_processes,
  public.employee_assignments,
  public.working_rules,
  public.employee_availability,
  public.leaves,
  public.holidays,
  public.rosters,
  public.roster_entries,
  public.roster_allocations,
  public.conflicts
TO authenticated;

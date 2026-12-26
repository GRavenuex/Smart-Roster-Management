-- =============================================================================
-- Smart Roster Management System — Phase 2 Incremental Schema Migration
-- File: 0003_phase2_scheduling.sql
--
-- Preserves all Phase 1 tables and data. Enhances the 4 prepared Phase 2
-- tables (rosters, roster_entries, roster_allocations, conflicts) and adds an
-- atomic transactional RPC function for saving generated/regenerated rosters.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Enhance public.rosters
-- -----------------------------------------------------------------------------
ALTER TABLE public.rosters
  ADD COLUMN IF NOT EXISTS generated_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS published_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS parent_roster_id UUID NULL REFERENCES public.rosters(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS notes TEXT NULL;

-- Normalize any legacy 'generated' status to 'draft'
UPDATE public.rosters SET status = 'draft' WHERE status = 'generated';

ALTER TABLE public.rosters DROP CONSTRAINT IF EXISTS rosters_status_check;
ALTER TABLE public.rosters
  ADD CONSTRAINT rosters_status_check
  CHECK (status IN ('draft', 'published', 'archived'));

-- Replace single unique (month, year) constraint with partial unique indexes
-- so a published roster can remain preserved while a draft revision exists.
ALTER TABLE public.rosters DROP CONSTRAINT IF EXISTS uq_rosters_month_year;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rosters_draft_month_year
  ON public.rosters (month, year)
  WHERE status = 'draft';

CREATE UNIQUE INDEX IF NOT EXISTS uq_rosters_published_month_year
  ON public.rosters (month, year)
  WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_rosters_month_year_status
  ON public.rosters (year, month, status);

-- -----------------------------------------------------------------------------
-- 2. Enhance public.roster_entries
-- -----------------------------------------------------------------------------
ALTER TABLE public.roster_entries
  ADD COLUMN IF NOT EXISTS is_manual_override BOOLEAN NOT NULL DEFAULT FALSE;

-- Migrate any legacy lowercase status values to canonical uppercase statuses
UPDATE public.roster_entries SET work_status = 'WORKING'     WHERE lower(work_status) = 'working';
UPDATE public.roster_entries SET work_status = 'WEEKLY_OFF'  WHERE lower(work_status) = 'weekly_off';
UPDATE public.roster_entries SET work_status = 'LEAVE'       WHERE lower(work_status) = 'leave';
UPDATE public.roster_entries SET work_status = 'COMP_OFF'    WHERE lower(work_status) = 'comp_off';
UPDATE public.roster_entries SET work_status = 'HOLIDAY'     WHERE lower(work_status) IN ('holiday', 'holiday_off');
UPDATE public.roster_entries SET work_status = 'UNAVAILABLE' WHERE lower(work_status) = 'unavailable';

ALTER TABLE public.roster_entries DROP CONSTRAINT IF EXISTS roster_entries_work_status_check;
ALTER TABLE public.roster_entries
  ADD CONSTRAINT roster_entries_work_status_check
  CHECK (work_status IN ('WORKING', 'WEEKLY_OFF', 'LEAVE', 'COMP_OFF', 'HOLIDAY', 'UNAVAILABLE'));

-- -----------------------------------------------------------------------------
-- 3. Enhance public.roster_allocations
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_roster_allocations_entry_bp
  ON public.roster_allocations (roster_entry_id, brand_process_id);

-- -----------------------------------------------------------------------------
-- 4. Enhance public.conflicts
-- -----------------------------------------------------------------------------
ALTER TABLE public.conflicts
  ADD COLUMN IF NOT EXISTS conflict_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS title TEXT NULL,
  ADD COLUMN IF NOT EXISTS required_staff INTEGER NULL,
  ADD COLUMN IF NOT EXISTS available_staff INTEGER NULL,
  ADD COLUMN IF NOT EXISTS shortage INTEGER NULL,
  ADD COLUMN IF NOT EXISTS affected_brand_id UUID NULL REFERENCES public.brands(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS affected_process_id UUID NULL REFERENCES public.processes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL;

-- Backfill conflict_key for any pre-existing rows before enforcing uniqueness
UPDATE public.conflicts
SET conflict_key = id::text
WHERE conflict_key IS NULL;

ALTER TABLE public.conflicts
  ALTER COLUMN conflict_key SET NOT NULL;

-- Migrate legacy severities/statuses if any exist
UPDATE public.conflicts SET severity = 'warning' WHERE severity = 'info';
UPDATE public.conflicts SET status = 'open' WHERE status = 'acknowledged';
UPDATE public.conflicts SET status = 'resolved' WHERE status = 'ignored';

ALTER TABLE public.conflicts DROP CONSTRAINT IF EXISTS conflicts_conflict_type_check;
ALTER TABLE public.conflicts
  ADD CONSTRAINT conflicts_conflict_type_check
  CHECK (conflict_type IN (
    'ZERO_COVERAGE',
    'INSUFFICIENT_STAFFING',
    'LEAVE_COVERAGE_CONFLICT',
    'WEEKLY_OFF_COVERAGE_CONFLICT',
    'EMPLOYEE_UNAVAILABLE',
    'CAPACITY_EXCEEDED',
    'INCOMPATIBLE_SHIFT',
    'INVALID_ASSIGNMENT',
    'WEEKLY_OFF_RULE_VIOLATION',
    'OPERATING_RULE_VIOLATION',
    'PREFERENCE_VIOLATION',
    'MULTI_BRAND_IMPACT'
  ));

ALTER TABLE public.conflicts DROP CONSTRAINT IF EXISTS conflicts_severity_check;
ALTER TABLE public.conflicts
  ADD CONSTRAINT conflicts_severity_check
  CHECK (severity IN ('critical', 'warning'));

ALTER TABLE public.conflicts DROP CONSTRAINT IF EXISTS conflicts_status_check;
ALTER TABLE public.conflicts
  ADD CONSTRAINT conflicts_status_check
  CHECK (status IN ('open', 'resolved'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_conflicts_roster_key
  ON public.conflicts (roster_id, conflict_key);

CREATE INDEX IF NOT EXISTS idx_conflicts_roster_severity_status
  ON public.conflicts (roster_id, severity, status);

CREATE INDEX IF NOT EXISTS idx_conflicts_brand_process
  ON public.conflicts (affected_brand_id, affected_process_id);

-- -----------------------------------------------------------------------------
-- 5. Atomic transactional save RPC for generated / regenerated draft rosters
--    Uses SECURITY INVOKER so PostgreSQL RLS policies remain strictly enforced.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_roster_snapshot(
  p_roster_id UUID,
  p_entries JSONB,
  p_allocations JSONB,
  p_conflicts JSONB,
  p_generated_at TIMESTAMPTZ DEFAULT NOW()
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
  v_entry_count INTEGER := 0;
  v_alloc_count INTEGER := 0;
  v_conflict_count INTEGER := 0;
BEGIN
  IF NOT public.is_operations_manager() THEN
    RAISE EXCEPTION 'Access denied. Operations manager role required.';
  END IF;

  SELECT status INTO v_status
  FROM public.rosters
  WHERE id = p_roster_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Roster not found.';
  END IF;

  IF v_status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft rosters can be overwritten. Create a draft revision first.';
  END IF;

  -- Clear prior snapshot atomically (cascades to roster_allocations)
  DELETE FROM public.roster_entries WHERE roster_id = p_roster_id;
  DELETE FROM public.conflicts WHERE roster_id = p_roster_id;

  -- Insert entries with deterministic caller-supplied UUIDs so allocations link cleanly
  INSERT INTO public.roster_entries (
    id, roster_id, employee_id, roster_date, work_status, notes, is_manual_override
  )
  SELECT
    (e->>'id')::uuid,
    p_roster_id,
    (e->>'employee_id')::uuid,
    (e->>'roster_date')::date,
    e->>'work_status',
    NULLIF(e->>'notes', ''),
    COALESCE((e->>'is_manual_override')::boolean, FALSE)
  FROM jsonb_array_elements(COALESCE(p_entries, '[]'::jsonb)) AS e;
  GET DIAGNOSTICS v_entry_count = ROW_COUNT;

  -- Insert allocations
  INSERT INTO public.roster_allocations (
    roster_entry_id, employee_assignment_id, brand_process_id,
    allocation_percentage, shift_start, shift_end
  )
  SELECT
    (a->>'roster_entry_id')::uuid,
    CASE WHEN NULLIF(a->>'employee_assignment_id', '') IS NULL THEN NULL ELSE (a->>'employee_assignment_id')::uuid END,
    (a->>'brand_process_id')::uuid,
    (a->>'allocation_percentage')::integer,
    CASE WHEN NULLIF(a->>'shift_start', '') IS NULL THEN NULL ELSE (a->>'shift_start')::time END,
    CASE WHEN NULLIF(a->>'shift_end', '') IS NULL THEN NULL ELSE (a->>'shift_end')::time END
  FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) AS a;
  GET DIAGNOSTICS v_alloc_count = ROW_COUNT;

  -- Insert conflicts (upsert on stable conflict_key)
  INSERT INTO public.conflicts (
    roster_id, conflict_key, conflict_date, employee_id, brand_process_id,
    affected_brand_id, affected_process_id, conflict_type, severity,
    title, description, required_staff, available_staff, shortage,
    suggested_resolution, status, resolved_at
  )
  SELECT
    p_roster_id,
    c->>'conflict_key',
    (c->>'conflict_date')::date,
    CASE WHEN NULLIF(c->>'employee_id', '') IS NULL THEN NULL ELSE (c->>'employee_id')::uuid END,
    CASE WHEN NULLIF(c->>'brand_process_id', '') IS NULL THEN NULL ELSE (c->>'brand_process_id')::uuid END,
    CASE WHEN NULLIF(c->>'affected_brand_id', '') IS NULL THEN NULL ELSE (c->>'affected_brand_id')::uuid END,
    CASE WHEN NULLIF(c->>'affected_process_id', '') IS NULL THEN NULL ELSE (c->>'affected_process_id')::uuid END,
    c->>'conflict_type',
    c->>'severity',
    NULLIF(c->>'title', ''),
    c->>'description',
    CASE WHEN c->'required_staff' IS NULL OR jsonb_typeof(c->'required_staff') = 'null' THEN NULL ELSE (c->>'required_staff')::integer END,
    CASE WHEN c->'available_staff' IS NULL OR jsonb_typeof(c->'available_staff') = 'null' THEN NULL ELSE (c->>'available_staff')::integer END,
    CASE WHEN c->'shortage' IS NULL OR jsonb_typeof(c->'shortage') = 'null' THEN NULL ELSE (c->>'shortage')::integer END,
    NULLIF(c->>'suggested_resolution', ''),
    COALESCE(c->>'status', 'open'),
    CASE WHEN NULLIF(c->>'resolved_at', '') IS NULL THEN NULL ELSE (c->>'resolved_at')::timestamptz END
  FROM jsonb_array_elements(COALESCE(p_conflicts, '[]'::jsonb)) AS c
  ON CONFLICT (roster_id, conflict_key) DO UPDATE SET
    severity = EXCLUDED.severity,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    required_staff = EXCLUDED.required_staff,
    available_staff = EXCLUDED.available_staff,
    shortage = EXCLUDED.shortage,
    suggested_resolution = EXCLUDED.suggested_resolution,
    status = EXCLUDED.status,
    resolved_at = EXCLUDED.resolved_at;
  GET DIAGNOSTICS v_conflict_count = ROW_COUNT;

  UPDATE public.rosters
  SET generated_at = p_generated_at,
      updated_at = NOW()
  WHERE id = p_roster_id;

  RETURN jsonb_build_object(
    'entries', v_entry_count,
    'allocations', v_alloc_count,
    'conflicts', v_conflict_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_roster_snapshot(UUID, JSONB, JSONB, JSONB, TIMESTAMPTZ) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Atomic conflict reconciliation helper (marks previously open conflicts
--    as resolved when they disappear on revalidation — never deletes history)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reconcile_roster_conflicts(
  p_roster_id UUID,
  p_conflicts JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_keys TEXT[];
  v_open_count INTEGER := 0;
  v_resolved_count INTEGER := 0;
BEGIN
  IF NOT public.is_operations_manager() THEN
    RAISE EXCEPTION 'Access denied. Operations manager role required.';
  END IF;

  SELECT COALESCE(array_agg(c->>'conflict_key'), ARRAY[]::TEXT[])
  INTO v_keys
  FROM jsonb_array_elements(COALESCE(p_conflicts, '[]'::jsonb)) AS c;

  -- Upsert currently detected open conflicts
  INSERT INTO public.conflicts (
    roster_id, conflict_key, conflict_date, employee_id, brand_process_id,
    affected_brand_id, affected_process_id, conflict_type, severity,
    title, description, required_staff, available_staff, shortage,
    suggested_resolution, status, resolved_at
  )
  SELECT
    p_roster_id,
    c->>'conflict_key',
    (c->>'conflict_date')::date,
    CASE WHEN NULLIF(c->>'employee_id', '') IS NULL THEN NULL ELSE (c->>'employee_id')::uuid END,
    CASE WHEN NULLIF(c->>'brand_process_id', '') IS NULL THEN NULL ELSE (c->>'brand_process_id')::uuid END,
    CASE WHEN NULLIF(c->>'affected_brand_id', '') IS NULL THEN NULL ELSE (c->>'affected_brand_id')::uuid END,
    CASE WHEN NULLIF(c->>'affected_process_id', '') IS NULL THEN NULL ELSE (c->>'affected_process_id')::uuid END,
    c->>'conflict_type',
    c->>'severity',
    NULLIF(c->>'title', ''),
    c->>'description',
    CASE WHEN c->'required_staff' IS NULL OR jsonb_typeof(c->'required_staff') = 'null' THEN NULL ELSE (c->>'required_staff')::integer END,
    CASE WHEN c->'available_staff' IS NULL OR jsonb_typeof(c->'available_staff') = 'null' THEN NULL ELSE (c->>'available_staff')::integer END,
    CASE WHEN c->'shortage' IS NULL OR jsonb_typeof(c->'shortage') = 'null' THEN NULL ELSE (c->>'shortage')::integer END,
    NULLIF(c->>'suggested_resolution', ''),
    'open',
    NULL
  FROM jsonb_array_elements(COALESCE(p_conflicts, '[]'::jsonb)) AS c
  ON CONFLICT (roster_id, conflict_key) DO UPDATE SET
    severity = EXCLUDED.severity,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    required_staff = EXCLUDED.required_staff,
    available_staff = EXCLUDED.available_staff,
    shortage = EXCLUDED.shortage,
    suggested_resolution = EXCLUDED.suggested_resolution,
    status = 'open',
    resolved_at = NULL;

  -- Mark any previously open conflicts no longer detected as resolved
  UPDATE public.conflicts
  SET status = 'resolved',
      resolved_at = COALESCE(resolved_at, NOW())
  WHERE roster_id = p_roster_id
    AND status = 'open'
    AND NOT (conflict_key = ANY(v_keys));
  GET DIAGNOSTICS v_resolved_count = ROW_COUNT;

  SELECT COUNT(*) INTO v_open_count
  FROM public.conflicts
  WHERE roster_id = p_roster_id AND status = 'open';

  RETURN jsonb_build_object(
    'open', v_open_count,
    'newly_resolved', v_resolved_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reconcile_roster_conflicts(UUID, JSONB) TO authenticated;

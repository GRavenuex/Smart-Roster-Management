import { z } from 'zod';
import { emptyToNull, optionalTimeSchema, uuidSchema } from './common.js';

export const generateRosterSchema = z.object({
  month: z.number().int().min(1, 'Month must be 1–12.').max(12, 'Month must be 1–12.'),
  year: z.number().int().min(2020, 'Invalid year.').max(2100, 'Invalid year.'),
});

export const regenerateRosterSchema = z.object({
  preserve_manual_overrides: z.boolean().default(true),
});

export const publishRosterSchema = z.object({
  acknowledge_warnings: z.boolean().default(false),
});

const allocationInputSchema = z.object({
  employee_assignment_id: z.preprocess(emptyToNull, uuidSchema.nullable().optional()),
  brand_process_id: uuidSchema,
  allocation_percentage: z.number().int().min(1).max(100),
  shift_start: z.preprocess(emptyToNull, optionalTimeSchema),
  shift_end: z.preprocess(emptyToNull, optionalTimeSchema),
});

export const entryEditSchema = z.object({
  work_status: z.enum([
    'WORKING',
    'WEEKLY_OFF',
    'LEAVE',
    'COMP_OFF',
    'HOLIDAY',
    'UNAVAILABLE',
  ]),
  notes: z.preprocess(emptyToNull, z.string().max(1000).nullable().optional()),
  allocations: z.array(allocationInputSchema).optional(),
  expected_updated_at: z.string().optional(),
  acknowledge_impact: z.boolean().optional(),
});

export const createAllocationSchema = z.object({
  roster_entry_id: uuidSchema,
  employee_assignment_id: z.preprocess(emptyToNull, uuidSchema.nullable().optional()),
  brand_process_id: uuidSchema,
  allocation_percentage: z.number().int().min(1).max(100),
  shift_start: z.preprocess(emptyToNull, optionalTimeSchema),
  shift_end: z.preprocess(emptyToNull, optionalTimeSchema),
});

export const updateAllocationSchema = z.object({
  allocation_percentage: z.number().int().min(1).max(100).optional(),
  shift_start: z.preprocess(emptyToNull, optionalTimeSchema),
  shift_end: z.preprocess(emptyToNull, optionalTimeSchema),
});

export const applyRecommendationSchema = z.object({
  employee_id: uuidSchema,
});

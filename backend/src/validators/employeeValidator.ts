import { z } from 'zod';
import {
  dateStringSchema,
  emptyToNull,
  optionalTextSchema,
  phoneSchema,
  uuidSchema,
  weekdaySchema,
} from './common.js';

export const createEmployeeSchema = z.object({
  employee_code: z
    .string()
    .trim()
    .min(2, 'Employee ID must be at least 2 characters.')
    .max(30, 'Employee ID cannot exceed 30 characters.'),
  full_name: z
    .string()
    .trim()
    .min(2, 'Full name is required.')
    .max(120, 'Full name is too long.'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  phone: z.preprocess(emptyToNull, phoneSchema),
  designation: z
    .string()
    .trim()
    .min(2, 'Designation is required.')
    .max(100, 'Designation is too long.'),
  pod_id: uuidSchema,
  joining_date: dateStringSchema,
  preferred_weekly_off: z.preprocess(emptyToNull, weekdaySchema.nullable().optional()),
  weekly_offs_per_week: z.number().int().min(0).max(3).default(1),
  is_active: z.boolean().default(true),
  notes: z.preprocess(emptyToNull, optionalTextSchema),
});

export const updateEmployeeSchema = createEmployeeSchema.partial();

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;

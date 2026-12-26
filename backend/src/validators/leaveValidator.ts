import { z } from 'zod';
import {
  dateStringSchema,
  emptyToNull,
  optionalTextSchema,
  uuidSchema,
} from './common.js';

const leaveBaseSchema = z.object({
  employee_id: uuidSchema,
  leave_type: z.enum([
    'planned_leave',
    'sick_leave',
    'casual_leave',
    'comp_off',
    'other',
  ]),
  start_date: dateStringSchema,
  end_date: dateStringSchema,
  reason: z.preprocess(emptyToNull, optionalTextSchema),
  status: z
    .enum(['pending', 'approved', 'rejected', 'cancelled'])
    .default('pending'),
});

function validateLeaveDates(
  data: Partial<z.infer<typeof leaveBaseSchema>>,
  ctx: z.RefinementCtx
): void {
  if (data.start_date && data.end_date && data.end_date < data.start_date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['end_date'],
      message: 'End date cannot be before start date.',
    });
  }
}

export const createLeaveSchema = leaveBaseSchema.superRefine(validateLeaveDates);
export const updateLeaveSchema = leaveBaseSchema
  .partial()
  .superRefine(validateLeaveDates);

export type CreateLeaveInput = z.infer<typeof createLeaveSchema>;
export type UpdateLeaveInput = z.infer<typeof updateLeaveSchema>;

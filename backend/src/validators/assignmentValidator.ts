import { z } from 'zod';
import {
  dateStringSchema,
  emptyToNull,
  optionalDateSchema,
  optionalTimeSchema,
  uuidSchema,
} from './common.js';

const assignmentBaseSchema = z.object({
  employee_id: uuidSchema,
  brand_process_id: uuidSchema,
  assignment_type: z.enum(['primary', 'backup']).default('primary'),
  allocation_percentage: z
    .number()
    .int('Allocation percentage must be a whole number.')
    .min(1, 'Allocation must be at least 1%.')
    .max(100, 'Allocation cannot exceed 100%.'),
  shift_start: z.preprocess(emptyToNull, optionalTimeSchema),
  shift_end: z.preprocess(emptyToNull, optionalTimeSchema),
  effective_from: dateStringSchema,
  effective_to: z.preprocess(emptyToNull, optionalDateSchema),
  is_active: z.boolean().default(true),
});

function validateAssignmentRefinements(
  data: Partial<z.infer<typeof assignmentBaseSchema>>,
  ctx: z.RefinementCtx
): void {
  if (
    data.effective_from &&
    data.effective_to &&
    data.effective_to < data.effective_from
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['effective_to'],
      message: 'Effective end date cannot be before the start date.',
    });
  }

  const hasStart = Boolean(data.shift_start);
  const hasEnd = Boolean(data.shift_end);
  if (hasStart !== hasEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [hasStart ? 'shift_end' : 'shift_start'],
      message: 'Provide both shift start and shift end times, or leave both blank.',
    });
  }
  if (hasStart && hasEnd && data.shift_start === data.shift_end) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['shift_end'],
      message: 'Shift end time must differ from shift start time.',
    });
  }
}

export const createAssignmentSchema = assignmentBaseSchema.superRefine(
  validateAssignmentRefinements
);

export const updateAssignmentSchema = assignmentBaseSchema
  .partial()
  .superRefine(validateAssignmentRefinements);

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;

import { z } from 'zod';
import {
  emptyToNull,
  optionalDateSchema,
  optionalTextSchema,
  weekdaySchema,
} from './common.js';

const availabilityBaseSchema = z.object({
  availability_type: z.enum(['recurring_weekday', 'date_range']),
  weekday: z.preprocess(emptyToNull, weekdaySchema.nullable().optional()),
  start_date: z.preprocess(emptyToNull, optionalDateSchema),
  end_date: z.preprocess(emptyToNull, optionalDateSchema),
  is_available: z.boolean().default(false),
  is_mandatory: z.boolean().default(true),
  reason: z.preprocess(emptyToNull, optionalTextSchema),
});

function validateAvailabilityRefinements(
  data: Partial<z.infer<typeof availabilityBaseSchema>>,
  ctx: z.RefinementCtx
): void {
  if (data.availability_type === 'recurring_weekday') {
    if (!data.weekday) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['weekday'],
        message: 'Select a weekday for recurring availability.',
      });
    }
    if (data.start_date || data.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['start_date'],
        message: 'Do not provide dates for a recurring weekday rule.',
      });
    }
  } else if (data.availability_type === 'date_range') {
    if (!data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['start_date'],
        message: 'Start date is required for a date-range rule.',
      });
    }
    if (!data.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: 'End date is required for a date-range rule.',
      });
    }
    if (data.start_date && data.end_date && data.end_date < data.start_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: 'End date cannot be before start date.',
      });
    }
    if (data.weekday) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['weekday'],
        message: 'Do not provide a weekday for a date-range rule.',
      });
    }
  }
}

export const createAvailabilitySchema = availabilityBaseSchema.superRefine(
  validateAvailabilityRefinements
);

export const updateAvailabilitySchema = availabilityBaseSchema
  .partial()
  .superRefine(validateAvailabilityRefinements);

export type CreateAvailabilityInput = z.infer<typeof createAvailabilitySchema>;
export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;

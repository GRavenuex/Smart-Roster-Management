import { z } from 'zod';
import {
  dateStringSchema,
  emptyToNull,
  optionalTimeSchema,
  uuidSchema,
} from './common.js';
import { OPERATING_PATTERN_DAYS } from '../utils/dates.js';

const dateOverrideSchema = z.object({
  date: dateStringSchema,
  minimum_staff: z
    .number()
    .int('Minimum staff must be a whole number.')
    .min(1, 'Minimum staff override must be at least 1.'),
  reason: z.string().trim().max(200).optional(),
});

const weekdayOverridesSchema = z
  .record(
    z.enum(['1', '2', '3', '4', '5', '6', '7']),
    z.number().int().min(1, 'Weekday minimum staff must be at least 1.')
  )
  .default({});

const workingRuleBaseSchema = z.object({
  brand_process_id: uuidSchema,
  operating_pattern: z.enum([
    '365_days',
    'daily_except_holidays',
    'sundays_and_holidays_off',
    'custom',
  ]),
  working_days: z
    .array(z.number().int().min(1).max(7))
    .min(1, 'Select at least one operating weekday.')
    .transform((days) => Array.from(new Set(days)).sort((a, b) => a - b)),
  works_on_public_holidays: z.boolean(),
  minimum_staff: z
    .number()
    .int('Minimum staff must be a positive integer.')
    .min(1, 'Minimum staff must be at least 1.'),
  weekday_staffing_overrides: weekdayOverridesSchema,
  date_staffing_overrides: z.array(dateOverrideSchema).default([]),
  shift_start: z.preprocess(emptyToNull, optionalTimeSchema),
  shift_end: z.preprocess(emptyToNull, optionalTimeSchema),
});

function validateWorkingRuleRefinements(
  data: Partial<z.infer<typeof workingRuleBaseSchema>>,
  ctx: z.RefinementCtx
): void {
  if (
    data.operating_pattern &&
    data.operating_pattern !== 'custom' &&
    data.working_days
  ) {
    const expected = OPERATING_PATTERN_DAYS[data.operating_pattern];
    const matchesDays =
      data.working_days.length === expected.workingDays.length &&
      expected.workingDays.every((d, i) => data.working_days![i] === d);
    if (!matchesDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['working_days'],
        message: `Working days do not match the selected "${data.operating_pattern}" pattern. Use "custom" for tailored schedules.`,
      });
    }
    if (
      data.works_on_public_holidays !== undefined &&
      data.works_on_public_holidays !== expected.worksOnPublicHolidays
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['works_on_public_holidays'],
        message: `Public holiday setting contradicts the selected "${data.operating_pattern}" pattern. Use "custom" for tailored schedules.`,
      });
    }
  }

  // Validate weekday staffing overrides only reference active operating days
  if (data.weekday_staffing_overrides && data.working_days) {
    for (const dayKey of Object.keys(data.weekday_staffing_overrides)) {
      if (!data.working_days.includes(Number(dayKey))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['weekday_staffing_overrides'],
          message: `Cannot set minimum staffing override for non-operating weekday ${dayKey}.`,
        });
      }
    }
  }

  // Prevent duplicate dates in date_staffing_overrides
  if (data.date_staffing_overrides) {
    const seen = new Set<string>();
    for (const item of data.date_staffing_overrides) {
      if (seen.has(item.date)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['date_staffing_overrides'],
          message: `Duplicate staffing override for date ${item.date}.`,
        });
        break;
      }
      seen.add(item.date);
    }
  }

  // Shift pair check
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

export const createWorkingRuleSchema = workingRuleBaseSchema.superRefine(
  validateWorkingRuleRefinements
);

export const updateWorkingRuleSchema = workingRuleBaseSchema
  .omit({ brand_process_id: true })
  .partial()
  .superRefine(validateWorkingRuleRefinements);

export type CreateWorkingRuleInput = z.infer<typeof createWorkingRuleSchema>;
export type UpdateWorkingRuleInput = z.infer<typeof updateWorkingRuleSchema>;

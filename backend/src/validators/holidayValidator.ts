import { z } from 'zod';
import { dateStringSchema, emptyToNull, optionalTextSchema } from './common.js';

export const createHolidaySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Holiday name is required.')
    .max(120, 'Holiday name is too long.'),
  holiday_date: dateStringSchema,
  description: z.preprocess(emptyToNull, optionalTextSchema),
});

export const updateHolidaySchema = createHolidaySchema.partial();

export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;
export type UpdateHolidayInput = z.infer<typeof updateHolidaySchema>;

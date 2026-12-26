import { z } from 'zod';
import { emptyToNull, optionalTextSchema } from './common.js';

export const createProcessSchema = z.object({
  process_code: z
    .string()
    .trim()
    .min(2, 'Short code is required.')
    .max(20, 'Short code is too long.')
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, 'Process name is required.')
    .max(120, 'Process name is too long.'),
  description: z.preprocess(emptyToNull, optionalTextSchema),
  is_active: z.boolean().default(true),
});

export const updateProcessSchema = createProcessSchema.partial();

export type CreateProcessInput = z.infer<typeof createProcessSchema>;
export type UpdateProcessInput = z.infer<typeof updateProcessSchema>;

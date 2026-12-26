import { z } from 'zod';
import { emptyToNull, optionalTextSchema, uuidSchema } from './common.js';

export const createPodSchema = z.object({
  pod_code: z
    .string()
    .trim()
    .min(2, 'Pod code is required.')
    .max(30, 'Pod code is too long.'),
  name: z
    .string()
    .trim()
    .min(2, 'Pod name is required.')
    .max(100, 'Pod name is too long.'),
  description: z.preprocess(emptyToNull, optionalTextSchema),
  lead_employee_id: z.preprocess(emptyToNull, uuidSchema.nullable().optional()),
  is_active: z.boolean().default(true),
});

export const updatePodSchema = createPodSchema.partial();

export type CreatePodInput = z.infer<typeof createPodSchema>;
export type UpdatePodInput = z.infer<typeof updatePodSchema>;

import { z } from 'zod';
import { uuidSchema } from './common.js';

export const createBrandProcessSchema = z.object({
  brand_id: uuidSchema,
  process_id: uuidSchema,
  is_active: z.boolean().default(true),
});

export const updateBrandProcessSchema = z.object({
  is_active: z.boolean(),
});

export type CreateBrandProcessInput = z.infer<typeof createBrandProcessSchema>;
export type UpdateBrandProcessInput = z.infer<typeof updateBrandProcessSchema>;

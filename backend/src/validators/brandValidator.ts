import { z } from 'zod';
import { emptyToNull, optionalTextSchema } from './common.js';

export const createBrandSchema = z.object({
  brand_code: z
    .string()
    .trim()
    .min(2, 'Brand code is required.')
    .max(30, 'Brand code is too long.'),
  name: z
    .string()
    .trim()
    .min(2, 'Brand name is required.')
    .max(120, 'Brand name is too long.'),
  industry: z
    .string()
    .trim()
    .min(2, 'Industry/category is required.')
    .max(100, 'Industry is too long.'),
  description: z.preprocess(emptyToNull, optionalTextSchema),
  is_active: z.boolean().default(true),
});

export const updateBrandSchema = createBrandSchema.partial();

export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;

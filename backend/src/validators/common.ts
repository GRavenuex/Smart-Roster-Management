import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid identifier format.');

export const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => {
    const [y, m, d] = val.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }, 'Invalid calendar date.');

export const timeStringSchema = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be in HH:MM format.')
  .refine((val) => {
    const [h, m] = val.split(':').map(Number);
    return h >= 0 && h <= 23 && m >= 0 && m <= 59;
  }, 'Invalid time value.');

export const optionalTimeSchema = timeStringSchema.nullable().optional();
export const optionalDateSchema = dateStringSchema.nullable().optional();
export const optionalTextSchema = z.string().trim().max(1000).nullable().optional();

export const weekdaySchema = z.number().int().min(1).max(7);

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[+]?[0-9\s\-()]{7,20}$/, 'Enter a valid phone number.')
  .nullable()
  .optional();

export function emptyToNull(val: unknown): unknown {
  if (typeof val === 'string' && val.trim() === '') return null;
  return val;
}

import { z } from 'zod';

export const optionalDocumentCodeReservation = z
  .string()
  .min(1)
  .max(1024)
  .optional();

export const optionalDocumentCode = z
  .string()
  .trim()
  .max(100)
  .transform((value) => value || undefined)
  .optional();

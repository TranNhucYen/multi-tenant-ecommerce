import { z } from 'zod';
import { positiveBigIntIdSchema } from '../authorization/pipes/positive-bigint-id.pipe';
import { returnInspectionSchema } from './dto/shipping.dto';
import { RETURN_INSPECTION_PREFIX } from './shipping.constants';

const recordedInspectionSchema = returnInspectionSchema.extend({
  checkedBy: positiveBigIntIdSchema,
});

type RecordedInspection = z.infer<typeof recordedInspectionSchema>;

export function writeReturnInspectionNote(inspection: RecordedInspection) {
  return RETURN_INSPECTION_PREFIX + JSON.stringify(inspection);
}

export function isReturnInspectionNote(note: string | null): note is string {
  return note?.startsWith(RETURN_INSPECTION_PREFIX) ?? false;
}

export function readReturnInspection(note: string | null) {
  if (!isReturnInspectionNote(note)) return null;
  try {
    const parsed = recordedInspectionSchema.safeParse(
      JSON.parse(note.slice(RETURN_INSPECTION_PREFIX.length)),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

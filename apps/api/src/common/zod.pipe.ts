import { HttpStatus, type PipeTransform } from '@nestjs/common';
import { isIsoDate, type IsoDate } from '@club/shared';
import { type z } from 'zod';
import { ApiError } from './api-error';

/** Validates a body or query with a zod schema from @club/shared. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const parsed = this.schema.safeParse(value ?? {});
    if (parsed.success) return parsed.data;
    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION', 'Invalid request', {
      issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
}

/** Validates a `YYYY-MM-DD` route parameter. */
export class IsoDatePipe implements PipeTransform<string, IsoDate> {
  transform(value: string): IsoDate {
    if (typeof value === 'string' && isIsoDate(value)) return value;
    throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION', 'Expected a date YYYY-MM-DD');
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates an id route parameter; a malformed id is simply "not found". */
export class IdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value === 'string' && UUID_RE.test(value)) return value.toLowerCase();
    throw new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Not found');
  }
}

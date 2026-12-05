import { HttpException, HttpStatus } from '@nestjs/common';
import { type ApiErrorBody, type ApiErrorCode } from '@club/shared';

/** An HTTP error with a stable code the web client translates. */
export class ApiError extends HttpException {
  constructor(status: number, code: ApiErrorCode, message?: string, extra?: Partial<ApiErrorBody>) {
    const body: ApiErrorBody = { statusCode: status, code, message: message ?? code, ...extra };
    super(body, status);
  }
}

export const notFound = (message = 'Not found') =>
  new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);

export const forbidden = (code: ApiErrorCode = 'FORBIDDEN', message?: string) =>
  new ApiError(HttpStatus.FORBIDDEN, code, message);

export const badRequest = (code: ApiErrorCode, message?: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, code, message);

export const conflict = (code: ApiErrorCode, message?: string) =>
  new ApiError(HttpStatus.CONFLICT, code, message);

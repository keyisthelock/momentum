/** Typed application errors → consistent JSON error responses ({ error: { code, message, details } }). */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(400, 'bad_request', message, details);
export const validationError = (details: unknown) => new AppError(422, 'validation_error', 'Some fields are invalid.', details);
export const unauthorized = (message = 'Please sign in to continue.') => new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'You do not have access to this resource.') => new AppError(403, 'forbidden', message);
/** Used for resources that do not exist *or belong to another user* — never reveal which. */
export const notFound = (what = 'Resource') => new AppError(404, 'not_found', `${what} not found.`);
export const conflict = (message: string) => new AppError(409, 'conflict', message);
export const featureUnavailable = (message: string) => new AppError(503, 'feature_unavailable', message);

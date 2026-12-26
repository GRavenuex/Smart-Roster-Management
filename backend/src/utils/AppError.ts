export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errors?: Array<{ field?: string; message: string }>;

  constructor(
    message: string,
    statusCode = 400,
    errors?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errors = errors;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function mapSupabaseError(
  error: { code?: string; message?: string; details?: string } | null | undefined,
  fallbackMessage = 'A database error occurred.'
): AppError {
  if (!error) return new AppError(fallbackMessage, 500);

  switch (error.code) {
    case '23505':
      return new AppError(
        'A record with this unique value already exists.',
        409
      );
    case '23P01':
      return new AppError(
        'This record overlaps with an existing active schedule or leave period.',
        409
      );
    case '23503':
      return new AppError(
        'Referenced record does not exist or cannot be removed while dependent records exist.',
        409
      );
    case '23514':
      return new AppError(
        'The submitted values violate a database constraint.',
        400
      );
    case '22P02':
      return new AppError('Invalid identifier or input format.', 400);
    case 'PGRST116':
      return new AppError('Requested record was not found.', 404);
    case 'P0001':
      // Custom trigger exception message written by our migrations
      return new AppError(error.message || 'Operation violates a business rule.', 400);
    default:
      return new AppError(fallbackMessage, 500);
  }
}

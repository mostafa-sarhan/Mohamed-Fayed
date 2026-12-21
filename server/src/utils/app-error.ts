/**
 * The only error type the app throws on purpose.
 * The error handler turns it into { error: { code, message } } with `status`.
 */
export class AppError extends Error {
  /**
   * Extra fields merged into the error body, for the few refusals a client
   * has to act on rather than only report: which devices are signed in, when
   * a cooldown lifts. Keep it to what the page needs — this is a response
   * body, not a debugging channel.
   */
  readonly details: Record<string, unknown> | undefined;

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.details = details;
    Error.captureStackTrace?.(this, AppError);
  }
}

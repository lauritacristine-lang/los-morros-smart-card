export type ErrorCode =
  | "UNAUTHENTICATED" | "FORBIDDEN" | "MODULE_DISABLED" | "NOT_FOUND" | "VALIDATION_ERROR"
  | "CONFLICT" | "INVALID_TRANSITION" | "PIN_REQUIRED" | "RATE_LIMITED" | "TABLE_CLOSED" | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, MODULE_DISABLED: 403, NOT_FOUND: 404, VALIDATION_ERROR: 400,
  CONFLICT: 409, INVALID_TRANSITION: 409, PIN_REQUIRED: 403, RATE_LIMITED: 429, TABLE_CLOSED: 409, INTERNAL: 500,
};

export class AppError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) {
    super(message);
  }
  get status() {
    return STATUS[this.code];
  }
}

export const notFound = (what = "Registro") => new AppError("NOT_FOUND", `${what} no encontrado`);

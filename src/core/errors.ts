/**
 * Иерархия ошибок приложения.
 * Все ошибки, которые может обработать CLI, наследуются от AppError.
 */

export type AppErrorCode =
  | 'CONFIG_ERROR'
  | 'CLI_USAGE_ERROR'
  | 'PATH_ACCESS_ERROR'
  | 'VALIDATION_ERROR'
  | 'USER_NOT_FOUND'
  | 'DUPLICATE_USER'
  | 'STORAGE_ERROR'
  | 'LLM_ERROR'
  | 'UNEXPECTED_ERROR';

export type ErrorContext = Readonly<Record<string, unknown>>;

export interface AppErrorOptions {
  readonly context?: ErrorContext;
  readonly cause?: unknown;
}

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly context: ErrorContext;

  constructor(code: AppErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.code = code;
    this.context = options.context ?? {};
  }
}

/** Ошибка чтения или валидации конфигурации. */
export class ConfigError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('CONFIG_ERROR', message, options);
  }
}

/** Ошибка использования CLI: неизвестная команда, отсутствующий аргумент. */
export class CliUsageError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('CLI_USAGE_ERROR', message, options);
  }
}

/** Попытка выйти за пределы разрешённого корневого каталога. */
export class PathAccessError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('PATH_ACCESS_ERROR', message, options);
  }
}

/** Нарушение бизнес-правил валидации входных данных. */
export class ValidationError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('VALIDATION_ERROR', message, options);
  }
}

/** Пользователь с указанным идентификатором не найден. */
export class UserNotFoundError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('USER_NOT_FOUND', message, options);
  }
}

/** Пользователь с таким email или идентификатором уже существует. */
export class DuplicateUserError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('DUPLICATE_USER', message, options);
  }
}

/** Ошибка чтения, разбора или записи хранилища. */
export class StorageError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('STORAGE_ERROR', message, options);
  }
}

/** Ошибка обращения к LLM-провайдеру или обработки его ответа. */
export class LlmError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('LLM_ERROR', message, options);
  }
}

/** Непредвиденная ошибка, не относящаяся к бизнес-логике. */
export class UnexpectedError extends AppError {
  constructor(message: string, options: AppErrorOptions = {}) {
    super('UNEXPECTED_ERROR', message, options);
  }
}

/** Проверяет, является ли значение ошибкой приложения. */
export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

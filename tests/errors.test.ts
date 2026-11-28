import { describe, expect, it } from 'vitest';
import {
  AppError,
  CliUsageError,
  ConfigError,
  DuplicateUserError,
  LlmError,
  PathAccessError,
  UnexpectedError,
  UserNotFoundError,
  ValidationError,
  isAppError,
} from '../src/core/errors.js';

describe('AppError', () => {
  it('сохраняет код, контекст и имя класса', () => {
    const error = new ConfigError('Некорректная конфигурация', {
      context: { variable: 'APP_LOG_LEVEL' },
    });

    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('CONFIG_ERROR');
    expect(error.context).toEqual({ variable: 'APP_LOG_LEVEL' });
    expect(error.name).toBe('ConfigError');
    expect(error.message).toBe('Некорректная конфигурация');
  });

  it('сохраняет исходную ошибку как cause', () => {
    const cause = new Error('исходная ошибка');
    const error = new UnexpectedError('Сбой', { cause });

    expect(error.cause).toBe(cause);
  });

  it.each([
    [new CliUsageError('usage'), 'CLI_USAGE_ERROR'],
    [new PathAccessError('path'), 'PATH_ACCESS_ERROR'],
    [new ValidationError('validation'), 'VALIDATION_ERROR'],
    [new UserNotFoundError('not found'), 'USER_NOT_FOUND'],
    [new DuplicateUserError('duplicate'), 'DUPLICATE_USER'],
    [new LlmError('llm'), 'LLM_ERROR'],
    [new UnexpectedError('unexpected'), 'UNEXPECTED_ERROR'],
  ])('назначает код %s', (error, expectedCode) => {
    expect(error.code).toBe(expectedCode);
  });
});

describe('isAppError', () => {
  it('возвращает true для ошибок приложения', () => {
    expect(isAppError(new ValidationError('ошибка'))).toBe(true);
  });

  it('возвращает false для обычных ошибок и значений', () => {
    expect(isAppError(new Error('ошибка'))).toBe(false);
    expect(isAppError('ошибка')).toBe(false);
    expect(isAppError(undefined)).toBe(false);
  });
});

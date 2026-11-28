import path from 'node:path';
import { ConfigError } from '../core/errors.js';
import { resolveInsideRoot } from '../core/pathGuard.js';
import type { AppConfig, LogFormat, LogLevel, SeedUser } from './types.js';

export const DEFAULT_LOG_LEVEL: LogLevel = 'info';
export const DEFAULT_LOG_FORMAT: LogFormat = 'text';
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_SEED_USERS: readonly SeedUser[] = [];
export const DEFAULT_USERS_FILE = 'data/users.xml';

const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const LOG_FORMATS: readonly LogFormat[] = ['text', 'json'];

/**
 * Собирает конфигурацию приложения из переменных окружения.
 * Дефолты заданы в одном месте, невалидные значения приводят к ConfigError.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const workspaceRoot = parseWorkspaceRoot(env.APP_WORKSPACE_ROOT);

  return {
    logLevel: parseLogLevel(env.APP_LOG_LEVEL),
    logFormat: parseLogFormat(env.APP_LOG_FORMAT),
    workspaceRoot,
    usersFile: parseUsersFile(env.APP_USERS_FILE, workspaceRoot),
    requestTimeoutMs: parseRequestTimeout(env.APP_REQUEST_TIMEOUT_MS),
    seedUsers: parseSeedUsers(env.APP_SEED_USERS),
  };
}

function parseLogLevel(value: string | undefined): LogLevel {
  if (isBlank(value)) {
    return DEFAULT_LOG_LEVEL;
  }

  const normalized = value.trim().toLowerCase();
  if (!isLogLevel(normalized)) {
    throw new ConfigError('Недопустимый уровень логирования', {
      context: { variable: 'APP_LOG_LEVEL', value },
    });
  }

  return normalized;
}

function parseLogFormat(value: string | undefined): LogFormat {
  if (isBlank(value)) {
    return DEFAULT_LOG_FORMAT;
  }

  const normalized = value.trim().toLowerCase();
  if (!isLogFormat(normalized)) {
    throw new ConfigError('Недопустимый формат логов', {
      context: { variable: 'APP_LOG_FORMAT', value },
    });
  }

  return normalized;
}

function parseWorkspaceRoot(value: string | undefined): string {
  if (isBlank(value)) {
    return process.cwd();
  }

  return path.resolve(value.trim());
}

/**
 * Разрешает путь к файлу пользователей относительно рабочего корня.
 * Выход за пределы корня запрещён (PathAccessError).
 */
function parseUsersFile(value: string | undefined, workspaceRoot: string): string {
  const relativePath = isBlank(value) ? DEFAULT_USERS_FILE : value.trim();
  return resolveInsideRoot(workspaceRoot, relativePath);
}

function parseRequestTimeout(value: string | undefined): number {
  if (isBlank(value)) {
    return DEFAULT_REQUEST_TIMEOUT_MS;
  }

  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ConfigError('Таймаут должен быть целым числом больше нуля', {
      context: { variable: 'APP_REQUEST_TIMEOUT_MS', value },
    });
  }

  return parsed;
}

/**
 * Разбирает JSON-массив пользователей для предзаполнения репозитория.
 * Здесь проверяется только структура; бизнес-валидация выполняется сервисом.
 */
function parseSeedUsers(value: string | undefined): readonly SeedUser[] {
  if (isBlank(value)) {
    return DEFAULT_SEED_USERS;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch (cause) {
    throw new ConfigError('APP_SEED_USERS содержит некорректный JSON', {
      context: { variable: 'APP_SEED_USERS' },
      cause,
    });
  }

  if (!Array.isArray(parsed)) {
    throw new ConfigError('APP_SEED_USERS должен быть JSON-массивом', {
      context: { variable: 'APP_SEED_USERS' },
    });
  }

  return parsed.map((item, index) => parseSeedUser(item, index));
}

function parseSeedUser(item: unknown, index: number): SeedUser {
  if (typeof item !== 'object' || item === null) {
    throw new ConfigError('Элемент APP_SEED_USERS должен быть объектом', {
      context: { variable: 'APP_SEED_USERS', index },
    });
  }

  const candidate = item as Record<string, unknown>;
  const { name, email } = candidate;
  if (typeof name !== 'string' || typeof email !== 'string') {
    throw new ConfigError('Элемент APP_SEED_USERS должен содержать строковые поля name и email', {
      context: { variable: 'APP_SEED_USERS', index },
    });
  }

  return { name, email };
}

function isLogLevel(value: string): value is LogLevel {
  return LOG_LEVELS.some((level) => level === value);
}

function isLogFormat(value: string): value is LogFormat {
  return LOG_FORMATS.some((format) => format === value);
}

function isBlank(value: string | undefined): value is undefined | '' {
  return value === undefined || value.trim().length === 0;
}

import path from 'node:path';
import { ConfigError } from '../core/errors.js';
import { resolveInsideRoot } from '../core/pathGuard.js';
import type { AppConfig, LlmConfig, LlmProvider, LogFormat, LogLevel, SeedUser } from './types.js';

export const DEFAULT_LOG_LEVEL: LogLevel = 'info';
export const DEFAULT_LOG_FORMAT: LogFormat = 'text';
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
export const DEFAULT_SEED_USERS: readonly SeedUser[] = [];
export const DEFAULT_USERS_FILE = 'data/users.xml';
export const DEFAULT_LLM_PROVIDER: LlmProvider = 'openai';
export const DEFAULT_LLM_MODEL = 'gpt-4o-mini';
export const DEFAULT_LLM_TEMPERATURE = 0.2;
export const DEFAULT_LLM_MAX_TOOL_STEPS = 4;

const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];
const LOG_FORMATS: readonly LogFormat[] = ['text', 'json'];
const LLM_PROVIDERS: readonly LlmProvider[] = ['openai'];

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
    llm: parseLlmConfig(env),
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

/**
 * Собирает настройки LLM. API-ключ здесь только читается: его наличие
 * проверяется лениво при создании клиента, чтобы команды users работали
 * без LLM-окружения.
 */
function parseLlmConfig(env: NodeJS.ProcessEnv): LlmConfig {
  const apiKey = parseOptionalApiKey(env.APP_LLM_API_KEY);
  const baseUrl = parseLlmBaseUrl(env.APP_LLM_BASE_URL);
  const maxTokens = parseLlmMaxTokens(env.APP_LLM_MAX_TOKENS);

  return {
    provider: parseLlmProvider(env.APP_LLM_PROVIDER),
    model: parseLlmModel(env.APP_LLM_MODEL),
    temperature: parseLlmTemperature(env.APP_LLM_TEMPERATURE),
    maxToolSteps: parseLlmMaxToolSteps(env.APP_LLM_MAX_TOOL_STEPS),
    ...(apiKey === undefined ? {} : { apiKey }),
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(maxTokens === undefined ? {} : { maxTokens }),
  };
}

function parseLlmProvider(value: string | undefined): LlmProvider {
  if (isBlank(value)) {
    return DEFAULT_LLM_PROVIDER;
  }

  const normalized = value.trim().toLowerCase();
  if (!isLlmProvider(normalized)) {
    throw new ConfigError('Недопустимый LLM-провайдер', {
      context: { variable: 'APP_LLM_PROVIDER', value },
    });
  }

  return normalized;
}

function parseLlmModel(value: string | undefined): string {
  if (isBlank(value)) {
    return DEFAULT_LLM_MODEL;
  }

  return value.trim();
}

function parseOptionalApiKey(value: string | undefined): string | undefined {
  if (isBlank(value)) {
    return undefined;
  }

  return value.trim();
}

function parseLlmBaseUrl(value: string | undefined): string | undefined {
  if (isBlank(value)) {
    return undefined;
  }

  const trimmed = value.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch (cause) {
    throw new ConfigError('APP_LLM_BASE_URL должен быть абсолютным URL', {
      context: { variable: 'APP_LLM_BASE_URL', value },
      cause,
    });
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError('APP_LLM_BASE_URL должен использовать протокол http или https', {
      context: { variable: 'APP_LLM_BASE_URL', value },
    });
  }

  return trimmed;
}

function parseLlmTemperature(value: string | undefined): number {
  if (isBlank(value)) {
    return DEFAULT_LLM_TEMPERATURE;
  }

  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 2) {
    throw new ConfigError('Температура LLM должна быть числом от 0 до 2', {
      context: { variable: 'APP_LLM_TEMPERATURE', value },
    });
  }

  return parsed;
}

function parseLlmMaxToolSteps(value: string | undefined): number {
  if (isBlank(value)) {
    return DEFAULT_LLM_MAX_TOOL_STEPS;
  }

  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ConfigError(
      'Количество шагов вызова инструментов должно быть целым числом больше нуля',
      {
        context: { variable: 'APP_LLM_MAX_TOOL_STEPS', value },
      },
    );
  }

  return parsed;
}

function parseLlmMaxTokens(value: string | undefined): number | undefined {
  if (isBlank(value)) {
    return undefined;
  }

  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new ConfigError('Лимит токенов должен быть целым числом больше нуля', {
      context: { variable: 'APP_LLM_MAX_TOKENS', value },
    });
  }

  return parsed;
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

function isLlmProvider(value: string): value is LlmProvider {
  return LLM_PROVIDERS.some((provider) => provider === value);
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

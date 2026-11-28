import { format as formatValue } from 'node:util';
import type { LogFormat, LogLevel } from '../config/types.js';

export type LogContext = Readonly<Record<string, unknown>>;

export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext, cause?: unknown): void;
}

export interface LoggerOptions {
  readonly level: LogLevel;
  readonly format: LogFormat;
  readonly stdout?: (line: string) => void;
  readonly stderr?: (line: string) => void;
  readonly now?: () => Date;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SECRET_KEY_PATTERN = /token|key|secret|password/i;
const MASKED_VALUE = '***';

/** Создаёт логгер с уровнями, форматами text/json и маскированием секретов. */
export function createLogger(options: LoggerOptions): Logger {
  const writeStdout = options.stdout ?? ((line: string) => process.stdout.write(`${line}\n`));
  const writeStderr = options.stderr ?? ((line: string) => process.stderr.write(`${line}\n`));
  const now = options.now ?? (() => new Date());
  const threshold = LEVEL_WEIGHT[options.level];

  const log = (
    level: LogLevel,
    message: string,
    context: LogContext = {},
    cause?: unknown,
  ): void => {
    if (LEVEL_WEIGHT[level] < threshold) {
      return;
    }

    const safeContext = maskSecrets(context);
    const timestamp = now().toISOString();
    const line =
      options.format === 'json'
        ? formatJsonLine(timestamp, level, message, safeContext, cause)
        : formatTextLine(timestamp, level, message, safeContext, cause);

    if (level === 'warn' || level === 'error') {
      writeStderr(line);
      return;
    }

    writeStdout(line);
  };

  return {
    debug: (message, context) => log('debug', message, context),
    info: (message, context) => log('info', message, context),
    warn: (message, context) => log('warn', message, context),
    error: (message, context, cause) => log('error', message, context, cause),
  };
}

/** Маскирует значения полей, имена которых похожи на секреты. */
export function maskSecrets(context: LogContext): LogContext {
  const masked: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(context)) {
    masked[key] = SECRET_KEY_PATTERN.test(key) ? MASKED_VALUE : value;
  }

  return masked;
}

function formatTextLine(
  timestamp: string,
  level: LogLevel,
  message: string,
  context: LogContext,
  cause: unknown,
): string {
  const parts = [`[${timestamp}]`, level.toUpperCase(), message];

  for (const [key, value] of Object.entries(context)) {
    parts.push(`${key}=${formatValue('%o', value)}`);
  }

  if (cause !== undefined) {
    parts.push(`cause=${formatValue('%o', describeCause(cause))}`);
  }

  return parts.join(' ');
}

function formatJsonLine(
  timestamp: string,
  level: LogLevel,
  message: string,
  context: LogContext,
  cause: unknown,
): string {
  const record: Record<string, unknown> = {
    time: timestamp,
    level,
    message,
    ...context,
  };

  if (cause !== undefined) {
    record.cause = describeCause(cause);
  }

  return JSON.stringify(record);
}

function describeCause(cause: unknown): unknown {
  if (cause instanceof Error) {
    return { name: cause.name, message: cause.message };
  }

  return cause;
}

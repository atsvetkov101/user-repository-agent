/** Уровни логирования. */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Форматы вывода логов. */
export type LogFormat = 'text' | 'json';

/** Поддерживаемые LLM-провайдеры. */
export type LlmProvider = 'openai';

/** Настройки LLM из переменных окружения. */
export interface LlmConfig {
  readonly provider: LlmProvider;
  readonly model: string;
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly temperature: number;
  readonly maxTokens?: number;
  /** Максимум шагов цикла вызова инструментов. */
  readonly maxToolSteps: number;
}

/** Пользователь, загружаемый в in-memory репозиторий при старте. */
export interface SeedUser {
  readonly name: string;
  readonly email: string;
}

/** Полная конфигурация приложения, собранная из переменных окружения. */
export interface AppConfig {
  readonly logLevel: LogLevel;
  readonly logFormat: LogFormat;
  readonly workspaceRoot: string;
  readonly usersFile: string;
  readonly requestTimeoutMs: number;
  readonly seedUsers: readonly SeedUser[];
  readonly llm: LlmConfig;
}

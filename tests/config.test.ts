import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LLM_MAX_TOOL_STEPS,
  DEFAULT_LLM_MODEL,
  DEFAULT_LLM_PROVIDER,
  DEFAULT_LLM_TEMPERATURE,
  DEFAULT_LOG_FORMAT,
  DEFAULT_LOG_LEVEL,
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_USERS_FILE,
  loadConfig,
} from '../src/config/config.js';
import { ConfigError, PathAccessError } from '../src/core/errors.js';

describe('loadConfig', () => {
  it('возвращает значения по умолчанию для пустого окружения', () => {
    const config = loadConfig({});

    expect(config.logLevel).toBe(DEFAULT_LOG_LEVEL);
    expect(config.logFormat).toBe(DEFAULT_LOG_FORMAT);
    expect(config.requestTimeoutMs).toBe(DEFAULT_REQUEST_TIMEOUT_MS);
    expect(config.workspaceRoot).toBe(process.cwd());
    expect(config.usersFile).toBe(path.resolve(process.cwd(), DEFAULT_USERS_FILE));
    expect(config.seedUsers).toEqual([]);
    expect(config.llm).toEqual({
      provider: DEFAULT_LLM_PROVIDER,
      model: DEFAULT_LLM_MODEL,
      temperature: DEFAULT_LLM_TEMPERATURE,
      maxToolSteps: DEFAULT_LLM_MAX_TOOL_STEPS,
    });
  });

  it('разрешает APP_USERS_FILE относительно рабочего корня', () => {
    const workspaceRoot = path.resolve('workspace');
    const config = loadConfig({
      APP_WORKSPACE_ROOT: workspaceRoot,
      APP_USERS_FILE: 'storage/users.xml',
    });

    expect(config.usersFile).toBe(path.join(workspaceRoot, 'storage', 'users.xml'));
  });

  it('запрещает APP_USERS_FILE вне рабочего корня', () => {
    expect(() =>
      loadConfig({
        APP_WORKSPACE_ROOT: path.resolve('workspace'),
        APP_USERS_FILE: '../outside.xml',
      }),
    ).toThrow(PathAccessError);
  });

  it('читает корректные значения из окружения', () => {
    const config = loadConfig({
      APP_LOG_LEVEL: 'debug',
      APP_LOG_FORMAT: 'json',
      APP_WORKSPACE_ROOT: 'data',
      APP_REQUEST_TIMEOUT_MS: '5000',
    });

    expect(config.logLevel).toBe('debug');
    expect(config.logFormat).toBe('json');
    expect(config.requestTimeoutMs).toBe(5000);
    expect(config.workspaceRoot).toBe(path.resolve('data'));
  });

  it('разбирает APP_SEED_USERS', () => {
    const config = loadConfig({
      APP_SEED_USERS: '[{"name":"Иван","email":"ivan@example.com"}]',
    });

    expect(config.seedUsers).toEqual([{ name: 'Иван', email: 'ivan@example.com' }]);
  });

  it('бросает ConfigError при недопустимом уровне логирования', () => {
    expect(() => loadConfig({ APP_LOG_LEVEL: 'verbose' })).toThrow(ConfigError);
  });

  it('бросает ConfigError при недопустимом формате логов', () => {
    expect(() => loadConfig({ APP_LOG_FORMAT: 'yaml' })).toThrow(ConfigError);
  });

  it.each(['0', '-1', 'abc', '1.5'])(
    'бросает ConfigError при некорректном таймауте %s',
    (value) => {
      expect(() => loadConfig({ APP_REQUEST_TIMEOUT_MS: value })).toThrow(ConfigError);
    },
  );

  it('бросает ConfigError при некорректном JSON в APP_SEED_USERS', () => {
    expect(() => loadConfig({ APP_SEED_USERS: '[{' })).toThrow(ConfigError);
  });

  it('бросает ConfigError, если APP_SEED_USERS не массив', () => {
    expect(() => loadConfig({ APP_SEED_USERS: '{"name":"Иван"}' })).toThrow(ConfigError);
  });

  it('бросает ConfigError, если элемент APP_SEED_USERS некорректен', () => {
    expect(() => loadConfig({ APP_SEED_USERS: '[{"name":"Иван"}]' })).toThrow(ConfigError);
    expect(() => loadConfig({ APP_SEED_USERS: '["Иван"]' })).toThrow(ConfigError);
  });

  it('разбирает настройки LLM из окружения', () => {
    const config = loadConfig({
      APP_LLM_PROVIDER: 'OpenAI',
      APP_LLM_MODEL: 'gpt-4o',
      APP_LLM_API_KEY: 'secret-key',
      APP_LLM_BASE_URL: 'https://example.com/v1',
      APP_LLM_TEMPERATURE: '0.5',
      APP_LLM_MAX_TOKENS: '1024',
      APP_LLM_MAX_TOOL_STEPS: '6',
    });

    expect(config.llm).toEqual({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'secret-key',
      baseUrl: 'https://example.com/v1',
      temperature: 0.5,
      maxTokens: 1024,
      maxToolSteps: 6,
    });
  });

  it('не требует APP_LLM_API_KEY при загрузке конфигурации', () => {
    const config = loadConfig({});

    expect(config.llm.apiKey).toBeUndefined();
  });

  it('игнорирует пустые значения LLM-переменных', () => {
    const config = loadConfig({
      APP_LLM_API_KEY: '   ',
      APP_LLM_BASE_URL: '   ',
      APP_LLM_MAX_TOKENS: '   ',
      APP_LLM_TEMPERATURE: '   ',
    });

    expect(config.llm.apiKey).toBeUndefined();
    expect(config.llm.baseUrl).toBeUndefined();
    expect(config.llm.maxTokens).toBeUndefined();
    expect(config.llm.temperature).toBe(DEFAULT_LLM_TEMPERATURE);
  });

  it('бросает ConfigError при недопустимом LLM-провайдере', () => {
    expect(() => loadConfig({ APP_LLM_PROVIDER: 'anthropic' })).toThrow(ConfigError);
  });

  it.each(['abc', '-1', '3'])('бросает ConfigError при некорректной температуре %s', (value) => {
    expect(() => loadConfig({ APP_LLM_TEMPERATURE: value })).toThrow(ConfigError);
  });

  it.each(['0', '-5', '1.5', 'abc'])(
    'бросает ConfigError при некорректном лимите токенов %s',
    (value) => {
      expect(() => loadConfig({ APP_LLM_MAX_TOKENS: value })).toThrow(ConfigError);
    },
  );

  it.each(['0', '-1', '1.5', 'abc'])(
    'бросает ConfigError при некорректном количестве шагов инструментов %s',
    (value) => {
      expect(() => loadConfig({ APP_LLM_MAX_TOOL_STEPS: value })).toThrow(ConfigError);
    },
  );

  it.each(['not-a-url', 'ftp://example.com'])(
    'бросает ConfigError при некорректном APP_LLM_BASE_URL %s',
    (value) => {
      expect(() => loadConfig({ APP_LLM_BASE_URL: value })).toThrow(ConfigError);
    },
  );
});

import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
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
});

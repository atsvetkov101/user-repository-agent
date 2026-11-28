import { describe, expect, it } from 'vitest';
import { createLogger, maskSecrets } from '../src/core/logger.js';

const FIXED_TIME = new Date('2026-01-01T00:00:00.000Z');

function createCollector() {
  const lines: string[] = [];
  return {
    lines,
    write: (line: string) => {
      lines.push(line);
    },
  };
}

describe('createLogger', () => {
  it('отсекает сообщения ниже уровня логирования', () => {
    const stdout = createCollector();
    const logger = createLogger({
      level: 'info',
      format: 'text',
      stdout: stdout.write,
      stderr: createCollector().write,
      now: () => FIXED_TIME,
    });

    logger.debug('отладочное сообщение');
    logger.info('информационное сообщение');

    expect(stdout.lines).toHaveLength(1);
    expect(stdout.lines[0]).toContain('информационное сообщение');
  });

  it('пишет предупреждения и ошибки в stderr', () => {
    const stdout = createCollector();
    const stderr = createCollector();
    const logger = createLogger({
      level: 'debug',
      format: 'text',
      stdout: stdout.write,
      stderr: stderr.write,
      now: () => FIXED_TIME,
    });

    logger.warn('предупреждение');
    logger.error('ошибка', { code: 'X' }, new Error('причина'));

    expect(stdout.lines).toHaveLength(0);
    expect(stderr.lines).toHaveLength(2);
    expect(stderr.lines[0]).toContain('WARN');
    expect(stderr.lines[1]).toContain('ERROR');
  });

  it('формирует JSON-строку с уровнем и контекстом', () => {
    const stdout = createCollector();
    const logger = createLogger({
      level: 'debug',
      format: 'json',
      stdout: stdout.write,
      stderr: createCollector().write,
      now: () => FIXED_TIME,
    });

    logger.info('событие', { userId: '42' });

    const record = JSON.parse(stdout.lines[0] ?? '{}') as Record<string, unknown>;
    expect(record).toMatchObject({
      time: FIXED_TIME.toISOString(),
      level: 'info',
      message: 'событие',
      userId: '42',
    });
  });

  it('маскирует секреты в контексте', () => {
    const stdout = createCollector();
    const logger = createLogger({
      level: 'debug',
      format: 'json',
      stdout: stdout.write,
      stderr: createCollector().write,
      now: () => FIXED_TIME,
    });

    logger.info('запрос', { apiKey: 'секрет', token: 'значение', userName: 'Иван' });

    const line = stdout.lines[0] ?? '';
    expect(line).not.toContain('секрет');
    expect(line).not.toContain('значение');
    expect(line).toContain('Иван');
  });
});

describe('maskSecrets', () => {
  it('маскирует поля с секретными именами и сохраняет остальные', () => {
    expect(
      maskSecrets({
        password: 'a',
        secretValue: 'b',
        apiKey: 'c',
        accessToken: 'd',
        email: 'ivan@example.com',
      }),
    ).toEqual({
      password: '***',
      secretValue: '***',
      apiKey: '***',
      accessToken: '***',
      email: 'ivan@example.com',
    });
  });
});

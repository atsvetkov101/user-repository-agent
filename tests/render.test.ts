import { describe, expect, it } from 'vitest';
import type { LlmToolInvocation } from '../src/domain/llm.js';
import { renderToolInvocationLog } from '../src/cli/render.js';

describe('renderToolInvocationLog', () => {
  it('печатает Status, Action и Data для успешного вызова', () => {
    const invocation: LlmToolInvocation = {
      tool: 'users_list',
      input: {},
      status: 'success',
      data: '[]',
      errors: [],
    };

    expect(renderToolInvocationLog(invocation)).toBe(
      ['Status: success', 'Action: users_list', 'Data: []'].join('\n'),
    );
  });

  it('добавляет аргументы инструмента в Action', () => {
    const invocation: LlmToolInvocation = {
      tool: 'users_add',
      input: { name: 'Иван', email: 'ivan@example.com' },
      status: 'success',
      data: '{"id":"1"}',
      errors: [],
    };

    expect(renderToolInvocationLog(invocation)).toContain(
      'Action: users_add {"name":"Иван","email":"ivan@example.com"}',
    );
  });

  it('печатает Errors только при наличии ошибок и прочерк вместо пустого Data', () => {
    const invocation: LlmToolInvocation = {
      tool: 'users_show',
      input: { id: 'missing' },
      status: 'error',
      data: '',
      errors: ['Пользователь не найден'],
    };

    expect(renderToolInvocationLog(invocation)).toBe(
      [
        'Status: error',
        'Action: users_show {"id":"missing"}',
        'Data: —',
        'Errors: Пользователь не найден',
      ].join('\n'),
    );
  });

  it('объединяет несколько ошибок через точку с запятой', () => {
    const invocation: LlmToolInvocation = {
      tool: 'users_add',
      input: {},
      status: 'error',
      data: '',
      errors: ['Некорректный email', 'Дубликат пользователя'],
    };

    expect(renderToolInvocationLog(invocation)).toContain(
      'Errors: Некорректный email; Дубликат пользователя',
    );
  });
});

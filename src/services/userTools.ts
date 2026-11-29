import { ValidationError } from '../core/errors.js';
import type { LlmTool } from '../domain/llm.js';
import type { UserService } from './userService.js';

/** Имена инструментов, доступных LLM. */
export const USER_TOOLS = {
  list: 'users_list',
  add: 'users_add',
  show: 'users_show',
} as const;

/** Системный промт по умолчанию: подсказывает модели использовать инструменты. */
export const USER_TOOLS_SYSTEM_PROMPT = [
  'Ты CLI-агент для работы с репозиторием пользователей.',
  'Если запрос касается списка пользователей, добавления пользователя или информации о пользователе,',
  'используй инструменты users_list, users_add и users_show, а не выдумывай данные.',
  'После вызова инструментов кратко ответь пользователю на русском языке.',
].join(' ');

/** Создаёт инструменты пользователей поверх бизнес-сервиса. */
export function createUserTools(service: UserService): readonly LlmTool[] {
  return [
    {
      name: USER_TOOLS.list,
      description: 'Возвращает список всех пользователей репозитория.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => service.listUsers(),
    },
    {
      name: USER_TOOLS.add,
      description:
        'Добавляет пользователя с именем и email. Возвращает созданного пользователя или ошибку.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Имя пользователя' },
          email: { type: 'string', description: 'Email пользователя' },
        },
        required: ['name', 'email'],
        additionalProperties: false,
      },
      execute: async (input) =>
        service.addUser({
          name: readString(input, 'name'),
          email: readString(input, 'email'),
        }),
    },
    {
      name: USER_TOOLS.show,
      description: 'Возвращает пользователя по его идентификатору.',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Идентификатор пользователя' },
        },
        required: ['id'],
        additionalProperties: false,
      },
      execute: async (input) => service.getUser(readString(input, 'id')),
    },
  ];
}

/** Читает обязательное непустое строковое поле аргументов инструмента. */
function readString(input: Readonly<Record<string, unknown>>, field: string): string {
  const value = input[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`Инструмент ожидает непустое строковое поле ${field}`, {
      context: { field },
    });
  }

  return value.trim();
}

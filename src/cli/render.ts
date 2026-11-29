import type { LlmToolInvocation } from '../domain/llm.js';
import type { User } from '../domain/user.js';

/** Форматирует одного пользователя для текстового вывода. */
export function renderUser(user: User): string {
  return [
    `ID: ${user.id}`,
    `Имя: ${user.name}`,
    `Email: ${user.email}`,
    `Создан: ${user.createdAt}`,
  ].join('\n');
}

/** Форматирует список пользователей для текстового вывода. */
export function renderUserList(users: readonly User[]): string {
  if (users.length === 0) {
    return 'Список пользователей пуст';
  }

  const lines = users.map(
    (user, index) =>
      `${index + 1}. ${user.name} <${user.email}> (id: ${user.id}, создан: ${user.createdAt})`,
  );

  return [`Пользователи (${users.length}):`, ...lines].join('\n');
}

/** Сериализует значение для вывода в формате JSON. */
export function renderJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** Форматирует ответ LLM для текстового или JSON-вывода. */
export function renderChatResponse(text: string, json: boolean): string {
  return json ? renderJson({ text }) : text;
}

/**
 * Форматирует запись лога о вызове инструмента в фиксированном виде:
 * Status, Action, Data и Errors (последняя строка — только при наличии ошибок).
 */
export function renderToolInvocationLog(invocation: LlmToolInvocation): string {
  const lines = [
    `Status: ${invocation.status}`,
    `Action: ${formatToolAction(invocation)}`,
    `Data: ${invocation.data.length > 0 ? invocation.data : '—'}`,
  ];

  if (invocation.errors.length > 0) {
    lines.push(`Errors: ${invocation.errors.join('; ')}`);
  }

  return lines.join('\n');
}

/** Описывает действие: имя инструмента и его аргументы. */
function formatToolAction(invocation: LlmToolInvocation): string {
  const args = JSON.stringify(invocation.input);
  return args === undefined || args === '{}' ? invocation.tool : `${invocation.tool} ${args}`;
}

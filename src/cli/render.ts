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

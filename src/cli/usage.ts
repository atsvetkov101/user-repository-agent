/** Формирует текст справки CLI. */
export function buildUsage(version: string): string {
  return [
    `user-repository-agent ${version}`,
    '',
    'Использование:',
    '  user-repository-agent users list [--json]',
    '  user-repository-agent users add --name <имя> --email <email> [--json]',
    '  user-repository-agent users show <id> [--json]',
    '  user-repository-agent --help',
    '  user-repository-agent --version',
    '',
    'Команды:',
    '  users list          Показать список пользователей',
    '  users add           Добавить пользователя',
    '  users show          Показать информацию о пользователе',
    '',
    'Флаги:',
    '  --json              Вывести результат в формате JSON',
    '',
    'Переменные окружения:',
    '  APP_LOG_LEVEL, APP_LOG_FORMAT, APP_WORKSPACE_ROOT, APP_REQUEST_TIMEOUT_MS, APP_SEED_USERS',
  ].join('\n');
}

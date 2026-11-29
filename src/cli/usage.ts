/** Формирует текст справки CLI. */
export function buildUsage(version: string): string {
  return [
    `user-repository-agent ${version}`,
    '',
    'Использование:',
    '  user-repository-agent users list [--json]',
    '  user-repository-agent users add --name <имя> --email <email> [--json]',
    '  user-repository-agent users show <id> [--json]',
    '  user-repository-agent ask <запрос...> [--system <текст>] [--json]',
    '  user-repository-agent --help',
    '  user-repository-agent --version',
    '',
    'Команды:',
    '  users list          Показать список пользователей',
    '  users add           Добавить пользователя',
    '  users show          Показать информацию о пользователе',
    '  ask                 Отправить запрос к LLM с инструментами users list/add/show',
    '',
    'Флаги:',
    '  --json              Вывести результат в формате JSON',
    '  --system <текст>    Системный промт для команды ask',
    '',
    'Переменные окружения:',
    '  APP_LOG_LEVEL, APP_LOG_FORMAT, APP_WORKSPACE_ROOT, APP_REQUEST_TIMEOUT_MS, APP_SEED_USERS,',
    '  APP_USERS_FILE, APP_LLM_PROVIDER, APP_LLM_MODEL, APP_LLM_API_KEY, APP_LLM_BASE_URL,',
    '  APP_LLM_TEMPERATURE, APP_LLM_MAX_TOKENS, APP_LLM_MAX_TOOL_STEPS',
  ].join('\n');
}

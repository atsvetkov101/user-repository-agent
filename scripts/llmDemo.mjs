// Демонстрационный прогон CLI без реального LLM-ключа.
// Поднимает локальный OpenAI-совместимый стенд (chat completions + tool calling),
// запускает собранный CLI (dist/index.js) и печатает фактические выводы команд.
// Использование: pnpm build && node scripts/llmDemo.mjs

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const EMAIL_RE = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i;

/** Читает тело HTTP-запроса в строку. */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Извлекает текст из content сообщения (строка или массив блоков). */
function textOf(content) {
  if (typeof content === 'string') {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((block) => {
        if (typeof block === 'string') {
          return block;
        }
        return block !== null && typeof block === 'object' && block.type === 'text'
          ? String(block.text ?? '')
          : '';
      })
      .join(' ');
  }

  return '';
}

/** Определяет вызов инструмента по тексту пользовательского запроса. */
function planToolCall(prompt) {
  const lower = prompt.toLowerCase();
  const id = prompt.match(UUID_RE)?.[0];

  if (lower.includes('добав')) {
    const name = prompt.match(/пользовател[а-яё]*\s+([A-ZА-ЯЁ][\wА-Яа-яЁё-]*)/u)?.[1] ?? 'Новый';
    const email = prompt.match(EMAIL_RE)?.[0] ?? 'user@example.com';
    return { name: 'users_add', args: { name, email } };
  }

  if (id !== undefined && /покажи|найди|информац|расскажи/.test(lower)) {
    return { name: 'users_show', args: { id } };
  }

  if (/список|всех|все пользовател/.test(lower)) {
    return { name: 'users_list', args: {} };
  }

  return undefined;
}

/** Формирует финальный ответ на основе результата инструмента. */
function finalAnswer(toolText) {
  const trimmed = toolText.trim();
  if (trimmed.startsWith('Ошибка')) {
    return trimmed;
  }

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return trimmed;
  }

  if (Array.isArray(parsed)) {
    const list = parsed.map((user) => `${user.name} <${user.email}>`).join(', ');
    return `В репозитории пользователей: ${parsed.length}. Список: ${list}.`;
  }

  if (parsed !== null && typeof parsed === 'object') {
    return `Пользователь ${parsed.name}: email ${parsed.email}, id ${parsed.id}, создан ${parsed.createdAt}.`;
  }

  return trimmed;
}

/** Формирует текстовый ответ без вызова инструментов. */
function plainAnswer(prompt) {
  const lower = prompt.toLowerCase();
  if (lower.includes('esm')) {
    return 'ESM (ECMAScript Modules) — стандартный формат модулей JavaScript: import/export, файлы .mjs или "type": "module" в package.json.';
  }
  if (lower.includes('имя')) {
    return 'Тест';
  }
  return 'Демонстрационный ответ локального LLM-стенда.';
}

/** Собирает ответ в формате OpenAI chat completion. */
function chatCompletion(model, message, finishReason) {
  return {
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, message, finish_reason: finishReason }],
    usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

/** Запускает локальный OpenAI-совместимый сервер на свободном порту. */
async function startMockServer() {
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }

    const body = JSON.parse(await readBody(req));
    const messages = body.messages ?? [];
    const lastUser = [...messages].reverse().find((message) => message.role === 'user');
    const lastTool = [...messages].reverse().find((message) => message.role === 'tool');

    let payload;
    if (lastTool !== undefined) {
      payload = chatCompletion(
        body.model,
        { role: 'assistant', content: finalAnswer(textOf(lastTool.content)) },
        'stop',
      );
    } else {
      const call = planToolCall(textOf(lastUser?.content));
      payload =
        call === undefined
          ? chatCompletion(
              body.model,
              { role: 'assistant', content: plainAnswer(textOf(lastUser?.content)) },
              'stop',
            )
          : chatCompletion(
              body.model,
              {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: `call_${Math.random().toString(16).slice(2, 10)}`,
                    type: 'function',
                    function: { name: call.name, arguments: JSON.stringify(call.args) },
                  },
                ],
              },
              'tool_calls',
            );
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { server, port: address.port };
}

const { server, port } = await startMockServer();
const workspace = mkdtempSync(path.join(tmpdir(), 'ura-demo-'));

const baseEnv = {
  ...process.env,
  APP_WORKSPACE_ROOT: workspace,
  APP_USERS_FILE: 'data/users.xml',
  APP_SEED_USERS: '[]',
  APP_LOG_LEVEL: process.env.DEMO_LOG_LEVEL ?? 'error',
  APP_LLM_PROVIDER: 'openai',
  APP_LLM_MODEL: 'mock-model',
  APP_LLM_API_KEY: 'mock-key',
  APP_LLM_BASE_URL: `http://127.0.0.1:${port}/v1`,
  APP_LLM_TEMPERATURE: '0.2',
};
delete baseEnv.APP_LLM_MAX_TOKENS;

/**
 * Запускает собранный CLI и печатает команду, код выхода и вывод.
 * Процесс запускается асинхронно: mock-сервер живёт в этом же процессе
 * и должен отвечать на HTTP-запросы CLI.
 */
function runCli(args, { quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['dist/index.js', ...args], {
      cwd: process.cwd(),
      env: baseEnv,
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => {
      const trimmedOut = stdout.trim();
      const trimmedErr = stderr.trim();

      if (!quiet) {
        console.log(`$ node dist/index.js ${args.map(quoteArg).join(' ')}`);
        if (trimmedOut.length > 0) {
          console.log(trimmedOut);
        }
        if (trimmedErr.length > 0) {
          console.log(`[stderr] ${trimmedErr}`);
        }
        console.log(`[exit ${code ?? 'null'}]\n`);
      }

      resolve({ code: code ?? 1, stdout: trimmedOut, stderr: trimmedErr });
    });
  });
}

function quoteArg(arg) {
  return /\s/.test(arg) ? JSON.stringify(arg) : arg;
}

try {
  console.log('=== Подготовка хранилища ===\n');
  await runCli(['users', 'add', '--name', 'Иван', '--email', 'ivan@example.com']);
  await runCli(['users', 'add', '--name', 'Пётр', '--email', 'petr@example.com']);

  console.log('=== Тестовые запросы к агенту ===\n');
  await runCli(['ask', 'Покажи всех пользователей']);
  await runCli(['ask', 'Добавь пользователя Мария с email maria@example.com']);

  const list = await runCli(['users', 'list', '--json'], { quiet: true });
  const users = JSON.parse(list.stdout);
  const maria = users.find((user) => user.name === 'Мария');
  if (maria === undefined) {
    throw new Error('Не удалось получить id пользователя Мария');
  }

  await runCli(['ask', `Покажи пользователя с id ${maria.id}`]);
  await runCli(['ask', 'Кратко объясни, что такое ESM']);
  await runCli([
    'ask',
    'Придумай имя для тестового пользователя',
    '--system',
    'Отвечай одним словом',
  ]);

  console.log('=== Итоговое состояние хранилища ===\n');
  await runCli(['users', 'list']);
} finally {
  server.close();
  rmSync(workspace, { recursive: true, force: true });
}

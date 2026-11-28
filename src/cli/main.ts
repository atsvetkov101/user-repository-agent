import { ConfigError, CliUsageError, DuplicateUserError, isAppError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';
import { createLogger } from '../core/logger.js';
import { loadConfig } from '../config/config.js';
import type { AppConfig, SeedUser } from '../config/types.js';
import type { LlmClient } from '../domain/llm.js';
import { createLlmClient } from '../llm/createLlmClient.js';
import { XmlUserRepository } from '../repositories/xmlUserRepository.js';
import { ChatService } from '../services/chatService.js';
import { UserService } from '../services/userService.js';
import { createUserTools, USER_TOOLS_SYSTEM_PROMPT } from '../services/userTools.js';
import { EXIT_CODES } from './exitCodes.js';
import type { ExitCode } from './exitCodes.js';
import { buildUsage } from './usage.js';
import { runAsk } from './commands/ask.js';
import { runUsersAdd } from './commands/usersAdd.js';
import { runUsersList } from './commands/usersList.js';
import { runUsersShow } from './commands/usersShow.js';

export interface RunOptions {
  readonly argv: readonly string[];
  readonly version: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly stdout?: (text: string) => void;
  readonly stderr?: (text: string) => void;
  readonly readStdin?: () => Promise<string>;
  readonly llmClientFactory?: (config: AppConfig) => LlmClient;
}

interface CommandDeps {
  readonly service: UserService;
  readonly logger: Logger;
  readonly write: (text: string) => void;
  readonly version: string;
  readonly createLlmClient: () => LlmClient;
  readonly readStdin: () => Promise<string>;
}

const VALUE_FLAGS = ['name', 'email', 'system'] as const;

type ValueFlag = (typeof VALUE_FLAGS)[number];

interface ParsedArgs {
  readonly positionals: readonly string[];
  readonly flags: ReadonlyMap<string, string>;
  readonly booleanFlags: ReadonlySet<string>;
  readonly json: boolean;
}

/** Точка входа CLI: конфигурация, зависимости, диспетчеризация и коды выхода. */
export async function run(options: RunOptions): Promise<ExitCode> {
  const writeStdout = options.stdout ?? ((text: string) => process.stdout.write(`${text}\n`));
  const writeStderr = options.stderr ?? ((text: string) => process.stderr.write(`${text}\n`));
  let logger: Logger | undefined;

  try {
    const config = loadConfig(options.env);
    logger = createLogger({
      level: config.logLevel,
      format: config.logFormat,
      stdout: writeStdout,
      stderr: writeStderr,
    });

    const repository = new XmlUserRepository(config.usersFile);
    const service = new UserService(repository);
    await seedUsers(service, config.seedUsers);

    const llmClientFactory =
      options.llmClientFactory ??
      ((appConfig: AppConfig) => createLlmClient(appConfig.llm, appConfig.requestTimeoutMs));

    return await dispatch(options.argv, {
      service,
      logger,
      write: writeStdout,
      version: options.version,
      createLlmClient: () => llmClientFactory(config),
      readStdin: options.readStdin ?? readStdinText,
    });
  } catch (error) {
    const message = describeErrorMessage(error);
    const context = isAppError(error) ? { code: error.code } : {};

    if (logger === undefined) {
      writeStderr(`Ошибка: ${message}`);
    } else {
      logger.error(message, context);
    }

    return exitCodeFor(error);
  }
}

async function dispatch(argv: readonly string[], deps: CommandDeps): Promise<ExitCode> {
  const [command, ...rest] = argv;

  if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
    deps.write(buildUsage(deps.version));
    return EXIT_CODES.success;
  }

  if (command === '--version' || command === '-v') {
    deps.write(deps.version);
    return EXIT_CODES.success;
  }

  if (command === 'users') {
    return dispatchUsers(rest, deps);
  }

  if (command === 'ask') {
    return dispatchAsk(rest, deps);
  }

  throw new CliUsageError(`Неизвестная команда: ${command}. Используйте --help.`, {
    context: { command },
  });
}

async function dispatchUsers(args: readonly string[], deps: CommandDeps): Promise<ExitCode> {
  const [subcommand, ...rest] = args;

  if (subcommand === undefined) {
    throw new CliUsageError('Не указана подкоманда users. Используйте --help.', {
      context: { command: 'users' },
    });
  }

  const parsed = parseArgs(rest);

  switch (subcommand) {
    case 'list': {
      assertOnlyFlags(parsed, [], `users ${subcommand}`);
      assertNoPositionals(parsed.positionals, subcommand);
      await runUsersList({ service: deps.service, write: deps.write, json: parsed.json });
      return EXIT_CODES.success;
    }

    case 'add': {
      assertOnlyFlags(parsed, ['name', 'email'], `users ${subcommand}`);
      assertNoPositionals(parsed.positionals, subcommand);

      const name = parsed.flags.get('name');
      const email = parsed.flags.get('email');
      if (name === undefined || email === undefined) {
        throw new CliUsageError('Для users add обязательны флаги --name и --email', {
          context: { command: 'users add' },
        });
      }

      await runUsersAdd({
        service: deps.service,
        write: deps.write,
        json: parsed.json,
        name,
        email,
      });
      return EXIT_CODES.success;
    }

    case 'show': {
      assertOnlyFlags(parsed, [], `users ${subcommand}`);
      const id = parsed.positionals[0];
      if (id === undefined) {
        throw new CliUsageError('Для users show требуется идентификатор пользователя', {
          context: { command: 'users show' },
        });
      }
      assertNoExtraPositionals(parsed.positionals, subcommand);

      await runUsersShow({ service: deps.service, write: deps.write, json: parsed.json, id });
      return EXIT_CODES.success;
    }

    default:
      throw new CliUsageError(`Неизвестная подкоманда users: ${subcommand}. Используйте --help.`, {
        context: { subcommand },
      });
  }
}

async function dispatchAsk(args: readonly string[], deps: CommandDeps): Promise<ExitCode> {
  const parsed = parseArgs(args);
  assertOnlyFlags(parsed, ['system'], 'ask');

  const promptArgument = parsed.positionals.join(' ').trim();
  const prompt = promptArgument.length > 0 ? promptArgument : (await deps.readStdin()).trim();

  if (prompt.length === 0) {
    throw new CliUsageError(
      'Для ask требуется текст запроса: передайте его аргументом или через stdin',
      { context: { command: 'ask' } },
    );
  }

  const system = parsed.flags.get('system')?.trim();
  const service = new ChatService({
    client: deps.createLlmClient(),
    defaultSystemPrompt: USER_TOOLS_SYSTEM_PROMPT,
  });

  const answer = await runAsk({
    service,
    write: deps.write,
    json: parsed.json,
    prompt,
    system: system === undefined || system.length === 0 ? undefined : system,
    tools: createUserTools(deps.service),
  });

  if (answer.toolInvocations.length > 0) {
    deps.logger.debug('Вызовы инструментов LLM', {
      tools: answer.toolInvocations.map((invocation) => invocation.tool),
      failed: answer.toolInvocations.filter((invocation) => !invocation.ok).length,
    });
  }

  return EXIT_CODES.success;
}

function parseArgs(args: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string>();
  const booleanFlags = new Set<string>();
  let json = false;

  let endOfFlags = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }

    if (!endOfFlags && arg === '--') {
      endOfFlags = true;
      continue;
    }

    if (!endOfFlags && arg === '--json') {
      json = true;
      continue;
    }

    if (!endOfFlags && arg.startsWith('--')) {
      const [key, inlineValue] = splitFlag(arg);
      if (key.length === 0) {
        throw new CliUsageError('Некорректный флаг', { context: { flag: arg } });
      }

      if (!isValueFlag(key)) {
        if (inlineValue !== undefined) {
          throw new CliUsageError(`Неизвестный флаг --${key}. Используйте --help.`, {
            context: { flag: key },
          });
        }
        booleanFlags.add(key);
        continue;
      }

      let value = inlineValue;
      if (value === undefined) {
        const next = args[index + 1];
        if (next === undefined || next.startsWith('--')) {
          throw new CliUsageError(`Флаг --${key} требует значения`, { context: { flag: key } });
        }
        value = next;
        index += 1;
      }

      flags.set(key, value);
      continue;
    }

    if (!endOfFlags && arg.startsWith('-')) {
      throw new CliUsageError(`Неизвестный флаг: ${arg}. Используйте --help.`, {
        context: { flag: arg },
      });
    }

    positionals.push(arg);
  }

  return { positionals, flags, booleanFlags, json };
}

function isValueFlag(value: string): value is ValueFlag {
  return VALUE_FLAGS.some((flag) => flag === value);
}

function splitFlag(arg: string): readonly [string, string | undefined] {
  const withoutPrefix = arg.slice(2);
  const separatorIndex = withoutPrefix.indexOf('=');

  if (separatorIndex === -1) {
    return [withoutPrefix, undefined];
  }

  return [withoutPrefix.slice(0, separatorIndex), withoutPrefix.slice(separatorIndex + 1)];
}

function assertOnlyFlags(parsed: ParsedArgs, allowed: readonly ValueFlag[], command: string): void {
  for (const key of parsed.flags.keys()) {
    if (!allowed.includes(key as ValueFlag)) {
      throw new CliUsageError(`Неизвестный флаг --${key} для ${command}`, {
        context: { flag: key, command },
      });
    }
  }

  for (const key of parsed.booleanFlags) {
    throw new CliUsageError(`Неизвестный флаг --${key} для ${command}`, {
      context: { flag: key, command },
    });
  }
}

function assertNoPositionals(positionals: readonly string[], subcommand: string): void {
  if (positionals.length > 0) {
    throw new CliUsageError(`Команда users ${subcommand} не принимает позиционных аргументов`, {
      context: { subcommand, args: positionals },
    });
  }
}

function assertNoExtraPositionals(positionals: readonly string[], subcommand: string): void {
  if (positionals.length > 1) {
    throw new CliUsageError(`Команда users ${subcommand} принимает только один аргумент`, {
      context: { subcommand, args: positionals },
    });
  }
}

async function seedUsers(service: UserService, seedUsers: readonly SeedUser[]): Promise<void> {
  for (const [index, seed] of seedUsers.entries()) {
    try {
      await service.addUser({ name: seed.name, email: seed.email });
    } catch (cause) {
      // Seed идемпотентен: уже существующие пользователи пропускаются.
      if (cause instanceof DuplicateUserError) {
        continue;
      }

      throw new ConfigError('Не удалось загрузить пользователя из APP_SEED_USERS', {
        context: { variable: 'APP_SEED_USERS', index },
        cause,
      });
    }
  }
}

function exitCodeFor(error: unknown): ExitCode {
  if (isAppError(error) && error.code === 'CLI_USAGE_ERROR') {
    return EXIT_CODES.usage;
  }

  return EXIT_CODES.failure;
}

function describeErrorMessage(error: unknown): string {
  if (isAppError(error)) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Неизвестная ошибка';
}

/** Читает stdin до EOF. В интерактивном терминале не блокирует выполнение. */
async function readStdinText(): Promise<string> {
  if (process.stdin.isTTY === true) {
    return '';
  }

  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks).toString('utf8');
}

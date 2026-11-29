import { HumanMessage, SystemMessage, ToolMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import { LlmError } from '../core/errors.js';
import type {
  LlmAnswer,
  LlmMessage,
  LlmTool,
  LlmToolClient,
  LlmToolInvocation,
  LlmToolStatus,
} from '../domain/llm.js';

/** Вызов инструмента в ответе модели. */
export interface LangChainToolCall {
  readonly name: string;
  readonly args: Record<string, unknown>;
  readonly id?: string;
}

/** Минимальный контракт chat-модели, достаточный для адаптера и тестов. */
export interface ChatModelPort {
  invoke(messages: BaseMessage[]): Promise<ChatModelResponse>;
  bindTools?(tools: readonly Record<string, unknown>[]): ChatModelPort;
}

/** Ответ модели в объёме, который использует адаптер. */
export interface ChatModelResponse {
  readonly content: unknown;
  readonly text?: string;
  readonly tool_calls?: readonly LangChainToolCall[];
}

/** Настройки адаптера. */
export interface LangChainLlmClientOptions {
  /** Максимум шагов цикла вызова инструментов. */
  readonly maxToolSteps: number;
}

/** Преобразует доменные сообщения в сообщения LangChain. */
export function toLangChainMessages(messages: readonly LlmMessage[]): BaseMessage[] {
  return messages.map((message) =>
    message.role === 'system'
      ? new SystemMessage(message.content)
      : new HumanMessage(message.content),
  );
}

/**
 * Извлекает текст ответа. Поддерживает строковый content и массив
 * текстовых блоков, а также готовый геттер text у сообщений LangChain.
 */
export function extractMessageText(message: ChatModelResponse): string {
  if (typeof message.text === 'string' && message.text.trim().length > 0) {
    return message.text;
  }

  if (typeof message.content === 'string') {
    return message.content;
  }

  if (Array.isArray(message.content)) {
    return message.content.map(extractTextBlock).join('');
  }

  return '';
}

/** Приводит доменный инструмент к формату, который принимает ChatOpenAI. */
export function toLangChainToolDefinition(tool: LlmTool): Record<string, unknown> {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  };
}

/** Адаптер LangChain за доменным портом LlmClient. */
export class LangChainLlmClient implements LlmToolClient {
  private readonly model: ChatModelPort;
  private readonly maxToolSteps: number;

  constructor(model: ChatModelPort, options: LangChainLlmClientOptions) {
    this.model = model;
    this.maxToolSteps = options.maxToolSteps;
  }

  async complete(messages: readonly LlmMessage[]): Promise<string> {
    let response: ChatModelResponse;

    try {
      response = await this.model.invoke(toLangChainMessages(messages));
    } catch (cause) {
      throw mapLlmError(cause);
    }

    return readAnswerText(response);
  }

  /**
   * Выполняет запрос с инструментами: модель может вызывать их несколько раз,
   * пока не вернёт финальный текстовый ответ или не будет достигнут лимит шагов.
   */
  async completeWithTools(
    messages: readonly LlmMessage[],
    tools: readonly LlmTool[],
  ): Promise<LlmAnswer> {
    if (tools.length === 0) {
      return { text: await this.complete(messages), toolInvocations: [] };
    }

    const bindTools = this.model.bindTools;
    if (bindTools === undefined) {
      throw new LlmError('LLM-клиент не поддерживает вызов инструментов', {
        context: { reason: 'tools_not_supported' },
      });
    }

    const boundModel = bindTools.call(this.model, tools.map(toLangChainToolDefinition));
    const conversation = toLangChainMessages(messages);
    const toolInvocations: LlmToolInvocation[] = [];

    for (let step = 0; step < this.maxToolSteps; step += 1) {
      let response: ChatModelResponse;

      try {
        response = await boundModel.invoke(conversation);
      } catch (cause) {
        throw mapLlmError(cause);
      }

      const toolCalls = response.tool_calls ?? [];
      if (toolCalls.length === 0) {
        return { text: readAnswerText(response), toolInvocations };
      }

      // Сообщение с tool_calls должно попасть в историю перед ответами инструментов.
      conversation.push(response as unknown as BaseMessage);

      for (const [index, call] of toolCalls.entries()) {
        const result = await executeToolCall(tools, call);
        toolInvocations.push({
          tool: call.name,
          input: call.args,
          status: result.status,
          data: result.data,
          errors: result.errors,
        });

        conversation.push(
          new ToolMessage({
            content: result.content,
            tool_call_id: call.id ?? `tool_call_${step}_${index}`,
          }),
        );
      }
    }

    throw new LlmError('Превышено допустимое количество шагов вызова инструментов', {
      context: { maxToolSteps: this.maxToolSteps },
    });
  }
}

/** Результат выполнения одного вызова инструмента. */
interface ToolCallResult {
  /** Текст, который получает модель в ToolMessage. */
  readonly content: string;
  /** Результат инструмента; при ошибке — пустая строка. */
  readonly data: string;
  readonly status: LlmToolStatus;
  readonly errors: readonly string[];
}

/** Выполняет один вызов инструмента, превращая ошибки в текст для модели. */
async function executeToolCall(
  tools: readonly LlmTool[],
  call: LangChainToolCall,
): Promise<ToolCallResult> {
  const tool = tools.find((candidate) => candidate.name === call.name);
  if (tool === undefined) {
    const message = `Неизвестный инструмент ${call.name}`;
    return { content: `Ошибка: ${message}`, data: '', status: 'error', errors: [message] };
  }

  try {
    const data = serializeToolResult(await tool.execute(call.args));
    return { content: data, data, status: 'success', errors: [] };
  } catch (cause) {
    const message = describeToolError(cause);
    return { content: `Ошибка: ${message}`, data: '', status: 'error', errors: [message] };
  }
}

/** Сериализует результат инструмента в текст для ToolMessage. */
function serializeToolResult(result: unknown): string {
  if (typeof result === 'string') {
    return result;
  }

  return JSON.stringify(result) ?? 'null';
}

/** Возвращает безопасное описание ошибки инструмента. */
function describeToolError(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'неизвестная ошибка';
}

/** Извлекает и проверяет текст ответа модели. */
function readAnswerText(response: ChatModelResponse): string {
  const text = extractMessageText(response).trim();
  if (text.length === 0) {
    throw new LlmError('LLM-провайдер вернул пустой ответ', {
      context: { reason: 'empty_response' },
    });
  }

  return text;
}

/** Преобразует ошибку провайдера в безопасную LlmError без утечки секретов. */
export function mapLlmError(cause: unknown): LlmError {
  const status = readErrorStatus(cause);

  if (status === 401 || status === 403) {
    return new LlmError('Ошибка авторизации LLM-провайдера. Проверьте APP_LLM_API_KEY', {
      context: { status },
      cause,
    });
  }

  if (status === 429) {
    return new LlmError('Превышен лимит запросов к LLM-провайдеру', {
      context: { status },
      cause,
    });
  }

  if (isTimeoutError(cause)) {
    return new LlmError('Превышено время ожидания ответа LLM-провайдера', { cause });
  }

  if (isNetworkError(cause)) {
    return new LlmError('Не удалось получить ответ от LLM-провайдера', { cause });
  }

  return new LlmError('Не удалось получить ответ от LLM-провайдера', { cause });
}

function extractTextBlock(block: unknown): string {
  if (typeof block === 'string') {
    return block;
  }

  if (typeof block === 'object' && block !== null) {
    const candidate = block as Record<string, unknown>;
    if (candidate.type === 'text' && typeof candidate.text === 'string') {
      return candidate.text;
    }
  }

  return '';
}

function readErrorStatus(cause: unknown): number | undefined {
  if (typeof cause !== 'object' || cause === null) {
    return undefined;
  }

  const record = cause as Record<string, unknown>;
  const response =
    typeof record.response === 'object' && record.response !== null
      ? (record.response as Record<string, unknown>)
      : undefined;

  const candidates = [record.status, record.statusCode, response?.status, response?.statusCode];

  for (const candidate of candidates) {
    const parsed = parseStatus(candidate);
    if (parsed !== undefined) {
      return parsed;
    }
  }

  return undefined;
}

function parseStatus(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : undefined;
  }

  return undefined;
}

function isTimeoutError(cause: unknown): boolean {
  return readErrorField(cause, 'name') === 'TimeoutError' || readErrorCode(cause) === 'ETIMEDOUT';
}

function isNetworkError(cause: unknown): boolean {
  const code = readErrorCode(cause);
  return (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'EAI_AGAIN' ||
    code === 'ECONNABORTED'
  );
}

function readErrorCode(cause: unknown): string | undefined {
  const code = readErrorField(cause, 'code');
  return typeof code === 'string' ? code : undefined;
}

function readErrorField(cause: unknown, field: string, depth = 0): unknown {
  if (typeof cause !== 'object' || cause === null || depth > 3) {
    return undefined;
  }

  const record = cause as Record<string, unknown>;
  if (record[field] !== undefined) {
    return record[field];
  }

  return readErrorField(record.cause, field, depth + 1);
}

import type { LlmAnswer, LlmTool } from '../../domain/llm.js';
import type { ChatService } from '../../services/chatService.js';
import { renderChatResponse } from '../render.js';

export interface AskOptions {
  readonly service: ChatService;
  readonly write: (text: string) => void;
  readonly prompt: string;
  readonly system: string | undefined;
  readonly json: boolean;
  readonly tools?: readonly LlmTool[];
}

/** Выполняет команду ask: запрос к LLM с доступными инструментами. */
export async function runAsk(options: AskOptions): Promise<LlmAnswer> {
  const answer =
    options.tools !== undefined && options.tools.length > 0
      ? await options.service.askWithTools(options.prompt, options.tools, options.system)
      : {
          text: await options.service.ask(options.prompt, options.system),
          toolInvocations: [],
        };

  options.write(renderChatResponse(answer.text, options.json));
  return answer;
}

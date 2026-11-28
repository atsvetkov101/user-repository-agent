import type { ChatService } from '../../services/chatService.js';
import { renderChatResponse } from '../render.js';

export interface AskOptions {
  readonly service: ChatService;
  readonly write: (text: string) => void;
  readonly prompt: string;
  readonly system: string | undefined;
  readonly json: boolean;
}

/** Выполняет команду ask: один текстовый запрос к LLM. */
export async function runAsk(options: AskOptions): Promise<void> {
  const answer = await options.service.ask(options.prompt, options.system);
  options.write(renderChatResponse(answer, options.json));
}

export type ContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
  role: 'system' | 'user';
  content: string | ContentPart[];
}

export interface CompletionRequest {
  model: string;
  messages: ChatMessage[];
  maxTokens: number;
}

export interface CompletionResult {
  content: string;
  totalTokens: number;
}

/** Erro do provedor de IA, já classificado: decide se vale tentar de novo. */
export class AiProviderError extends Error {
  constructor(
    readonly kind: 'retryable' | 'busy' | 'unavailable',
    message: string,
  ) {
    super(message);
  }
}

export interface AiProvider {
  readonly name: string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export interface StreamChunk {
  /** Trecho novo de texto. */
  delta?: string;
  /** Tokens totais, quando o provedor informa (normalmente no último pedaço). */
  totalTokens?: number;
  /** Motivo do fim ("stop", "length"...). "length" = cortado pelo limite: texto incompleto. */
  finish?: string;
}

export interface StreamingAiProvider extends AiProvider {
  stream(req: CompletionRequest & { signal?: AbortSignal }): AsyncIterable<StreamChunk>;
}

export function canStream(p: AiProvider | null): p is StreamingAiProvider {
  return !!p && typeof (p as Partial<StreamingAiProvider>).stream === 'function';
}

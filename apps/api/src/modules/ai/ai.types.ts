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

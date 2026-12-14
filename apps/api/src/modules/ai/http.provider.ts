import {
  AiProviderError,
  type AiProvider,
  type CompletionRequest,
  type CompletionResult,
} from './ai.types';

/**
 * Cliente para APIs compatíveis com OpenAI (OpenRouter, Gemini OpenAI-compat, etc.).
 * A chave só existe no servidor; o navegador nunca fala com o provedor.
 */
export class HttpAiProvider implements AiProvider {
  readonly name = 'http';

  constructor(
    private readonly opts: {
      baseUrl: string;
      apiKey: string;
      appOrigin: string;
      timeoutMs: number;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await doFetch(`${this.opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.opts.apiKey}`,
          'content-type': 'application/json',
          // Identificação recomendada pelo OpenRouter; ignorada por outros provedores.
          'HTTP-Referer': this.opts.appOrigin,
          'X-Title': 'LOFY',
        },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          max_tokens: req.maxTokens,
          temperature: 0.2,
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(this.opts.timeoutMs),
      });
    } catch {
      throw new AiProviderError('retryable', 'falha de rede ou tempo esgotado');
    }
    if (res.status === 429) throw new AiProviderError('busy', 'provedor ocupado (429)');
    if (res.status === 401 || res.status === 402 || res.status === 403) {
      throw new AiProviderError('unavailable', `provedor recusou (HTTP ${res.status})`);
    }
    if (!res.ok) throw new AiProviderError('retryable', `HTTP ${res.status}`);

    const body = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[];
      usage?: { total_tokens?: unknown };
    } | null;
    const content = body?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new AiProviderError('retryable', 'resposta vazia');
    }
    const tokens = typeof body?.usage?.total_tokens === 'number' ? body.usage.total_tokens : 0;
    return { content, totalTokens: tokens };
  }
}

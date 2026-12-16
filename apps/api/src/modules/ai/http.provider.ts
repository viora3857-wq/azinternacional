import {
  AiProviderError,
  type CompletionRequest,
  type CompletionResult,
  type StreamChunk,
  type StreamingAiProvider,
} from './ai.types';

/**
 * Cliente para APIs compatíveis com OpenAI (OpenRouter, Gemini OpenAI-compat, etc.).
 * A chave só existe no servidor; o navegador nunca fala com o provedor.
 */
export class HttpAiProvider implements StreamingAiProvider {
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

  private get isOpenRouter(): boolean {
    return this.opts.baseUrl.includes('openrouter.ai');
  }

  private get isGemini(): boolean {
    return this.opts.baseUrl.includes('generativelanguage.googleapis.com');
  }

  /** Parâmetros para limitar o "raciocínio" interno, que gasta o limite de tokens. */
  private reasoningParams(model: string): Record<string, unknown> {
    if (this.isOpenRouter) return { reasoning: { effort: 'low', exclude: true } };
    // Gemini 2.5: "none" desliga o raciocínio. Gemini 3+: nem todo modelo aceita "none";
    // "low" é aceito por todos e mantém o raciocínio curto.
    if (this.isGemini) return { reasoning_effort: model.includes('2.5') ? 'none' : 'low' };
    return {};
  }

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
          // Modelos que "pensam" podem gastar todo o limite no raciocínio e devolver
          // resposta vazia. No OpenRouter, pede raciocínio curto e fora da resposta.
          ...this.reasoningParams(req.model),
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
    if (!res.ok) throw new AiProviderError('retryable', await httpError(res));

    const body = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
      usage?: { total_tokens?: unknown };
    } | null;
    const content = body?.choices?.[0]?.message?.content;
    if (body?.choices?.[0]?.finish_reason === 'length') {
      throw new AiProviderError('retryable', 'resposta cortada pelo limite de tokens');
    }
    if (typeof content !== 'string' || !content.trim()) {
      throw new AiProviderError('retryable', 'resposta vazia');
    }
    const tokens = typeof body?.usage?.total_tokens === 'number' ? body.usage.total_tokens : 0;
    return { content, totalTokens: tokens };
  }

  /** Texto em pedaços (SSE do padrão OpenAI). Erros antes do 1º pedaço viram AiProviderError. */
  async *stream(req: CompletionRequest & { signal?: AbortSignal }): AsyncIterable<StreamChunk> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    const signals = [AbortSignal.timeout(this.opts.timeoutMs)];
    if (req.signal) signals.push(req.signal);
    let res: Response;
    try {
      res = await doFetch(`${this.opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.opts.apiKey}`,
          'content-type': 'application/json',
          'HTTP-Referer': this.opts.appOrigin,
          'X-Title': 'LOFY',
        },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          max_tokens: req.maxTokens,
          temperature: 0.4,
          stream: true,
          // Pede o total de tokens no fim: cada provedor tem o seu parâmetro.
          ...(this.isOpenRouter
            ? { usage: { include: true } }
            : { stream_options: { include_usage: true } }),
          ...this.reasoningParams(req.model),
        }),
        signal: AbortSignal.any(signals),
      });
    } catch {
      throw new AiProviderError('retryable', 'falha de rede ou tempo esgotado');
    }
    if (res.status === 429) throw new AiProviderError('busy', 'provedor ocupado (429)');
    if (res.status === 401 || res.status === 402 || res.status === 403) {
      throw new AiProviderError('unavailable', `provedor recusou (HTTP ${res.status})`);
    }
    if (!res.ok || !res.body) throw new AiProviderError('retryable', await httpError(res));

    const decoder = new TextDecoder();
    let buffer = '';
    for await (const bytes of res.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(bytes, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        const chunk = parseSseLine(line);
        if (chunk === 'done') return;
        if (chunk) yield chunk;
      }
    }
  }
}

/** Interpreta uma linha "data: {...}" do SSE. Comentários e linhas vazias são ignorados. */
export function parseSseLine(line: string): StreamChunk | 'done' | null {
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  if (payload === '[DONE]') return 'done';
  let body: {
    choices?: { delta?: { content?: unknown }; finish_reason?: unknown }[];
    usage?: { total_tokens?: unknown };
    error?: unknown;
  };
  try {
    body = JSON.parse(payload) as typeof body;
  } catch {
    return null;
  }
  if (body.error) throw new AiProviderError('retryable', 'erro no meio da resposta');
  const out: StreamChunk = {};
  const delta = body.choices?.[0]?.delta?.content;
  if (typeof delta === 'string' && delta) out.delta = delta;
  if (typeof body.usage?.total_tokens === 'number') out.totalTokens = body.usage.total_tokens;
  const finish = body.choices?.[0]?.finish_reason;
  if (typeof finish === 'string' && finish) out.finish = finish;
  return out.delta || out.totalTokens || out.finish ? out : null;
}

/** Resumo do erro do provedor para o log: status + mensagem curta, sem o pedido. */
async function httpError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  let msg = '';
  try {
    const j = JSON.parse(text) as unknown;
    const first = Array.isArray(j) ? j[0] : j;
    const e = (first as { error?: { message?: unknown } } | null)?.error?.message;
    if (typeof e === 'string') msg = e;
  } catch {
    msg = text;
  }
  return `HTTP ${res.status}${msg ? `: ${msg.replace(/\s+/g, ' ').slice(0, 200)}` : ''}`;
}

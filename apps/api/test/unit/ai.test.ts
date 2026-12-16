import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { extractJson } from '../../src/modules/ai/ai.service';
import { AiProviderError } from '../../src/modules/ai/ai.types';
import { HttpAiProvider } from '../../src/modules/ai/http.provider';

describe('extractJson', () => {
  it('aceita JSON puro, com cercas ``` e com texto em volta', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Claro! Aqui está: {"a":{"b":2}} Espero ter ajudado.')).toEqual({
      a: { b: 2 },
    });
  });
  it('recusa resposta sem objeto ou com JSON quebrado', () => {
    expect(() => extractJson('não sei')).toThrow();
    expect(() => extractJson('{"a":')).toThrow();
  });
  it('o schema é quem decide: formato errado não passa', () => {
    const schema = z.object({ a: z.number() });
    expect(schema.safeParse(extractJson('{"a":"1"}')).success).toBe(false);
  });
});

describe('HttpAiProvider', () => {
  const opts = {
    baseUrl: 'https://openrouter.ai/api/v1/',
    apiKey: 'sk-test',
    appOrigin: 'https://app',
    timeoutMs: 1000,
  };
  const req = { model: 'm', messages: [{ role: 'system' as const, content: 'x' }], maxTokens: 10 };

  it('chama /chat/completions com Bearer e pede JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { total_tokens: 42 },
        }),
      ),
    );
    const res = await new HttpAiProvider({ ...opts, fetchImpl }).complete(req);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init.headers.authorization).toBe('Bearer sk-test');
    expect(JSON.parse(init.body).response_format).toEqual({ type: 'json_object' });
    expect(res).toEqual({ content: '{"ok":true}', totalTokens: 42 });
    // No OpenRouter, raciocínio curto para não esgotar o limite antes da resposta.
    expect(JSON.parse(init.body).reasoning).toEqual({ effort: 'low', exclude: true });
  });

  it('não manda o parâmetro de raciocínio para outros provedores', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] })),
      );
    await new HttpAiProvider({ ...opts, baseUrl: 'https://outro.example/v1', fetchImpl }).complete(
      req,
    );
    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).not.toHaveProperty('reasoning');
  });

  it.each([
    [429, 'busy'],
    [401, 'unavailable'],
    [402, 'unavailable'],
    [500, 'retryable'],
  ])('HTTP %i vira erro "%s"', async (status, kind) => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('{}', { status }));
    await expect(new HttpAiProvider({ ...opts, fetchImpl }).complete(req)).rejects.toMatchObject({
      kind,
    });
  });

  it('falha de rede e resposta vazia são retentáveis', async () => {
    const down = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    await expect(
      new HttpAiProvider({ ...opts, fetchImpl: down }).complete(req),
    ).rejects.toBeInstanceOf(AiProviderError);
    const empty = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [] })));
    await expect(
      new HttpAiProvider({ ...opts, fetchImpl: empty }).complete(req),
    ).rejects.toMatchObject({ kind: 'retryable' });
  });
});

describe('HttpAiProvider.stream', () => {
  it('usa o parâmetro padrão de uso de tokens fora do OpenRouter (ex.: Gemini)', async () => {
    const { HttpAiProvider } = await import('../../src/modules/ai/http.provider');
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response('data: {"choices":[{"delta":{"content":"oi"}}]}\n\ndata: [DONE]\n\n'),
      );
    const p = new HttpAiProvider({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
      apiKey: 'k',
      appOrigin: 'https://app',
      timeoutMs: 1000,
      fetchImpl,
    });
    const out: string[] = [];
    for await (const c of p.stream({ model: 'm', messages: [], maxTokens: 10 }))
      if (c.delta) out.push(c.delta);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.stream_options).toEqual({ include_usage: true });
    expect(body).not.toHaveProperty('usage');
    expect(body).not.toHaveProperty('reasoning');
    expect(body.reasoning_effort).toBe('none');
    expect(out).toEqual(['oi']);
  });
});

describe('parseSseLine', () => {
  it('lê trechos, uso de tokens, fim e ignora o resto', async () => {
    const { parseSseLine } = await import('../../src/modules/ai/http.provider');
    expect(parseSseLine('data: {"choices":[{"delta":{"content":"oi"}}]}')).toEqual({ delta: 'oi' });
    expect(parseSseLine('data: {"choices":[],"usage":{"total_tokens":42}}')).toEqual({
      totalTokens: 42,
    });
    expect(parseSseLine('data: [DONE]')).toBe('done');
    expect(parseSseLine('data: {"choices":[{"delta":{},"finish_reason":"length"}]}')).toEqual({
      finish: 'length',
    });
    expect(parseSseLine(': OPENROUTER PROCESSING')).toBeNull();
    expect(parseSseLine('data: {"choices":[{"delta":{}}]}')).toBeNull();
    expect(() => parseSseLine('data: {"error":{"message":"x"}}')).toThrow();
  });
});

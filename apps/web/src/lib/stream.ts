import { ApiError } from './api';
import { ERROR_CODES, type ErrorCode } from '@az/shared';

const isCode = (c: unknown): c is ErrorCode =>
  typeof c === 'string' && (ERROR_CODES as readonly string[]).includes(c);

/**
 * POST que recebe Server-Sent Events do back-end. Chama onDelta a cada trecho.
 * Erros antes do streaming chegam como JSON normal; depois, como "event: error".
 * Sempre mesma origem e cookie HttpOnly: nenhuma chave no navegador.
 */
export async function postStream(
  path: string,
  body: unknown,
  onDelta: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError('NETWORK', 0);
  }

  if (!res.ok || !res.headers.get('content-type')?.includes('text/event-stream') || !res.body) {
    const data = (await res.json().catch(() => null)) as {
      error?: { code?: unknown; requestId?: string; fields?: string[] };
    } | null;
    const code = data?.error?.code;
    throw new ApiError(
      isCode(code) ? code : 'UNKNOWN',
      res.status,
      data?.error?.fields ?? [],
      data?.error?.requestId,
    );
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let sep: number;
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const event = /^event: (\w+)/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1] ?? '{}';
      const parsed = JSON.parse(data) as { d?: unknown; code?: unknown };
      if (event === 'done') finished = true;
      else if (event === 'error')
        throw new ApiError(isCode(parsed.code) ? parsed.code : 'AI_FAILED', 502);
      else if (typeof parsed.d === 'string') onDelta(parsed.d);
    }
  }
  // Conexão caiu sem "done": o texto está incompleto e não deve ser mostrado como pronto.
  if (!finished) throw new ApiError('AI_FAILED', 502);
}

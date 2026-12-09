import { AppError } from '../../lib/errors';
import type { EmailMessage, EmailProvider } from './email.types';

/** Envio transacional pela API do Resend (https://resend.com/docs/api-reference/emails/send-email). */
export class ResendProvider implements EmailProvider {
  readonly name = 'resend';

  constructor(
    private readonly opts: {
      apiKey: string;
      fromAddress: string;
      fromName: string;
      fetchImpl?: typeof fetch;
      timeoutMs?: number;
    },
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    let res: Response;
    try {
      res = await doFetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.opts.apiKey}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          from: `${this.opts.fromName} <${this.opts.fromAddress}>`,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          tags: [{ name: 'category', value: message.tag }],
        }),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
      });
    } catch (cause) {
      throw new AppError('EMAIL_DELIVERY_FAILED', { cause });
    }
    if (!res.ok) {
      // Só o status vai para o erro; o corpo pode ecoar o destinatário.
      throw new AppError('EMAIL_DELIVERY_FAILED', {
        cause: new Error(`Resend respondeu HTTP ${res.status}`),
      });
    }
  }
}

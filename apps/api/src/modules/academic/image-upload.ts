import express from 'express';
import { AppError } from '../../lib/errors';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Lê o corpo só em memória; nada vai para disco. */
export const rawImage = express.raw({ type: IMAGE_TYPES, limit: MAX_UPLOAD_BYTES });

/** Confere a assinatura binária: não confia só no Content-Type enviado. */
export function detectImageType(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buf.length > 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/** Valida o corpo e devolve a imagem como data URL para a IA. */
export function imageDataUrl(body: unknown): string {
  if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError('UPLOAD_INVALID');
  const type = detectImageType(body);
  if (!type) throw new AppError('UPLOAD_INVALID');
  return `data:${type};base64,${body.toString('base64')}`;
}

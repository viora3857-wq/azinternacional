import { LOGO_MAX_BYTES } from '@az/shared';

const MAX_SIDE = 480;

/**
 * Reduz o logo no navegador antes de enviar. Redesenhar também descarta os metadados da foto
 * (local, aparelho). Lança erro se o arquivo não for uma imagem legível.
 */
export async function shrinkLogo(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const encode = (type: string) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  // PNG mantém a transparência; foto grande demais em PNG vai em WebP.
  for (const type of ['image/png', 'image/webp']) {
    const blob = await encode(type);
    if (blob && blob.size <= LOGO_MAX_BYTES) return blob;
  }
  throw new Error('too big');
}

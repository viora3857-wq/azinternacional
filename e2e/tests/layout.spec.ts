import { expect, test } from '@playwright/test';
import { onboard, registerAndConfirm, uniqueEmail } from './helpers';

test('nenhuma tela vaza para os lados em celular de 360 px', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await registerAndConfirm(page, request, uniqueEmail('layout'));
  await onboard(page, 'Rui Campos');
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of [
    '/',
    '/privacy',
    '/dashboard',
    '/report-card',
    '/universities',
    '/study',
    '/exams',
    '/guidance',
    '/profile',
    '/settings',
  ]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, path).toBe(0);
  }
  expect(errors).toEqual([]);
});

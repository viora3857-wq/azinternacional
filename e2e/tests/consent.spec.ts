import { expect, test } from '@playwright/test';
import pg from 'pg';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

test('mudança nos termos pede novo aceite antes de continuar', async ({ page, request }) => {
  const email = uniqueEmail('aceite');
  await registerAndConfirm(page, request, email);
  await onboard(page, 'Lia Prado');

  // Simula um aceite de versão antiga direto no banco de teste.
  const db = new pg.Client(
    process.env.E2E_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/az_e2e',
  );
  await db.connect();
  await db.query(
    `update public.consents set document_version = '2026-01-01'
      where user_id = (select id from public.users where email = $1)`,
    [email],
  );
  await db.end();

  await page.goto('/exams');
  await expect(page).toHaveURL(/consent/);
  await expectAccessible(page);
  await page.screenshot({ path: 'test-results/consent.png', fullPage: true });
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(page).toHaveURL(/consent/);
  await page.getByRole('checkbox', { name: /Termos de uso/ }).check();
  await page.getByRole('checkbox', { name: /Política de privacidade/ }).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Lia Prado', level: 1 })).toBeVisible();
});

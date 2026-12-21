import { expect, test } from '@playwright/test';
import { expectAccessible, linkFromOutbox, requestLogin } from './helpers';

test('dono vê o painel e cadastra escola', async ({ page, request }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Receber link de acesso por e-mail' }).click();
  await requestLogin(page, 'owner@az.example');
  await page.goto(await linkFromOutbox(request, 'owner@az.example', 'magic_link'));

  await page.getByRole('link', { name: 'Painel da escola' }).first().click();
  await expect(page.getByRole('heading', { name: 'Painel da escola', level: 1 })).toBeVisible();
  await expect(page.getByText('Por privacidade, você vê só contagens e médias')).toBeVisible();
  await expectAccessible(page);

  const domain = `e2e-${Date.now()}.example`;
  await page.getByLabel('Nome da escola').fill('Colégio E2E');
  await page.getByLabel('Domínio do e-mail').fill(domain);
  await page.getByRole('button', { name: 'Adicionar escola' }).click();
  await expect(page.getByText('Escola adicionada.')).toBeVisible();
  await expect(page.getByText(`@${domain}`)).toBeVisible();
});

import { expect, test } from '@playwright/test';
import { expectAccessible, linkFromOutbox, requestLogin } from './helpers';

test('dono vê o painel e cadastra escola', async ({ page, request }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Receber link de acesso por e-mail' }).click();
  await requestLogin(page, 'owner@az.example');
  await page.goto(await linkFromOutbox(request, 'owner@az.example', 'magic_link'));

  await page.getByRole('link', { name: 'Painel da escola' }).first().click();
  await expect(page.getByRole('heading', { name: 'Painel do owner', level: 1 })).toBeVisible();
  await expect(page.getByText('Por privacidade, você vê só contagens e médias')).toBeVisible();
  await expectAccessible(page);

  const domain = `e2e-${Date.now()}.example`;
  await page.getByLabel('Nome da escola').fill('Colégio E2E');
  // Domínio público é barrado no próprio formulário, com mensagem clara.
  await page.getByLabel('Domínio do e-mail (opcional)').fill('gmail.com');
  await page.getByRole('button', { name: 'Adicionar escola' }).click();
  await expect(page.getByText('Não use domínio de e-mail público')).toBeVisible();

  await page.getByLabel('Domínio do e-mail (opcional)').fill(`@${domain.toUpperCase()}`);
  await page.getByLabel('E-mails liberados (opcional)').fill(`e2e.${Date.now()}@gmail.com`);
  await page.getByRole('button', { name: 'Adicionar escola' }).click();
  await expect(page.getByText(/Escola adicionada\. Código de desconto: LOFY-/)).toBeVisible();
  await expect(page.getByText(`@${domain}`)).toBeVisible();
  await expectAccessible(page);

  // Seções podem ser ocultadas.
  await page.getByText('Resumo').click();
  await expect(page.getByText('Tokens de IA no mês')).toBeHidden();
  await page.screenshot({ path: 'test-results/owner-panel.png', fullPage: true });
});

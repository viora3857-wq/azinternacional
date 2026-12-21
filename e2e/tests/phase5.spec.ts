import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

test('aluno pesquisa teste externo e faz a conversa vocacional até o resultado', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await registerAndConfirm(page, request, uniqueEmail('fase5'));
  await onboard(page, 'Bia Torres');

  await page.getByRole('link', { name: 'Orientação' }).first().click();
  await expect(page.getByRole('heading', { name: 'Orientação', level: 1 })).toBeVisible();
  await expectAccessible(page);

  // Testes externos: sugestão pronta, resultado validado e link montado pelo sistema.
  await page.getByRole('button', { name: 'TOEFL', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'TOEFL iBT' })).toBeVisible();
  await expect(page.getByText('0 a 120')).toBeVisible();
  await expect(page.getByRole('link', { name: /Buscar site oficial/ })).toHaveAttribute(
    'href',
    'https://www.google.com/search?q=TOEFL%20iBT%20site%20oficial',
  );
  await expectAccessible(page);

  // Teste vocacional.
  await page.getByRole('tab', { name: 'Teste vocacional' }).click();
  await page.getByRole('button', { name: 'Começar conversa' }).click();
  await expect(page.getByText('o que você mais gosta de fazer no seu tempo livre?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver meu resultado' })).toBeDisabled();
  const answers = [
    'Montar coisas e jogar xadrez',
    'Matemática e física',
    'Sozinho',
    'Resolver problemas',
  ];
  for (const [i, a] of answers.entries()) {
    await page.getByLabel('Sua resposta').fill(a);
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(page.getByText(`${i + 1} de 12 respostas`)).toBeVisible();
  }
  await expect(page.getByText('Montar coisas e jogar xadrez')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Ver meu resultado' }).click();
  await expect(page.getByRole('heading', { name: 'Seu resultado' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Engenharia de Computação')).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Investigativo' })).toHaveAttribute(
    'aria-valuenow',
    '5',
  );
  await expectAccessible(page);

  await page.reload();
  await page.getByRole('tab', { name: 'Teste vocacional' }).click();
  await expect(page.getByRole('heading', { name: 'Seu resultado' })).toBeVisible();
});

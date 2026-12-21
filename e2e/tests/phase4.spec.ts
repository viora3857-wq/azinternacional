import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

test('aluno gera prova, responde, recebe correção (objetivas + IA) e vê evolução', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await registerAndConfirm(page, request, uniqueEmail('fase4'));
  await onboard(page, 'Lia Prado');

  await page.getByRole('link', { name: 'Provas' }).first().click();
  await expect(page.getByRole('heading', { name: 'Provas', level: 1 })).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel('Matéria').fill('Física');
  await page.getByLabel('Tema').fill('Velocidade média');
  await page.getByLabel('Questões objetivas (0 a 10)').fill('2');
  await page.getByLabel('Questões dissertativas (0 a 5)').fill('1');
  await page.getByText('Difícil', { exact: true }).click();
  await page.getByRole('button', { name: 'Gerar prova' }).click();

  await expect(page.getByRole('heading', { name: 'Prova simulada: velocidade média' })).toBeVisible(
    {
      timeout: 15_000,
    },
  );
  await expect(page.getByText('Conteúdo gerado por inteligência artificial').first()).toBeVisible();
  await expectAccessible(page);

  // Q1 certa (B), Q2 errada (A), dissertativa respondida.
  await page
    .getByRole('group', { name: /Questão 1/ })
    .getByRole('radio', { name: 'B) 50 km/h' })
    .check();
  await page
    .getByRole('group', { name: /Questão 2/ })
    .getByRole('radio', { name: 'A) km/h' })
    .check();
  await page
    .getByLabel(/Questão 3/)
    .fill('Média é o deslocamento total dividido pelo tempo total.');
  await page.getByRole('button', { name: 'Entregar prova' }).click();

  await expect(page.getByText('Nota 5,7')).toBeVisible({ timeout: 15_000 });
  await page.getByText('Ver correção e gabarito').click();
  await expect(page.getByText('corrigida por IA')).toBeVisible();
  await expect(page.getByText('Correção simulada', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Evolução por matéria' })).toBeVisible();
  await expect(page.getByText('Média 5,7')).toBeVisible();
  await expectAccessible(page);

  // Persistência: após recarregar, a nota continua lá.
  await page.reload();
  await expect(page.getByText('Nota 5,7')).toBeVisible();
});

test('entrega com questão em branco pede confirmação', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('fase4b'));
  await onboard(page, 'Davi Melo');
  await page.goto('/exams');
  await page.getByLabel('Matéria').fill('Física');
  await page.getByLabel('Tema').fill('Velocidade média');
  await page.getByLabel('Questões objetivas (0 a 10)').fill('2');
  await page.getByLabel('Questões dissertativas (0 a 5)').fill('1');
  await page.getByRole('button', { name: 'Gerar prova' }).click();
  await expect(page.getByRole('button', { name: 'Entregar prova' })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Entregar prova' }).click();
  await expect(page.getByText('Há 3 questões em branco. Elas valem zero.')).toBeVisible();
  await page.getByRole('button', { name: 'Entregar mesmo assim' }).click();
  await expect(page.getByText('Nota 0')).toBeVisible({ timeout: 15_000 });
});

test('aluno envia redação ENEM e vê nota por competência', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('redacao'));
  await onboard(page, 'Caio Nunes');
  await page.goto('/exams');
  await page.getByRole('tab', { name: 'Redação' }).click();
  await expect(page.getByText('Nenhuma redação ainda')).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel('Tema').fill('Desafios da educação no Brasil');
  await page.getByLabel('Sua redação').fill('curto');
  await page.getByRole('button', { name: 'Enviar para correção' }).click();
  await expect(page.getByText('A redação precisa ter entre 300 e 6.000 caracteres.')).toBeVisible();
  await page
    .getByLabel('Sua redação')
    .fill('A educação transforma a sociedade brasileira. '.repeat(10));
  await page.getByRole('button', { name: 'Enviar para correção' }).click();

  await expect(page.getByText('680 / 1.000')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('meter', { name: 'C5 · Proposta de intervenção' })).toHaveAttribute(
    'aria-valuenow',
    '80',
  );
  await expectAccessible(page);
});

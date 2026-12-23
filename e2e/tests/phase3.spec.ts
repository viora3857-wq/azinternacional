import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

test('aluno gera plano de estudos, marca progresso e abre explicação e slides', async ({
  page,
  request,
}) => {
  await registerAndConfirm(page, request, uniqueEmail('fase3'));
  await onboard(page, 'Rui Campos');

  await page.getByRole('link', { name: 'Plano de estudos' }).first().click();
  await expect(page.getByRole('heading', { name: 'Plano de estudos', level: 1 })).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel('Período').fill('1º semestre de 2027');
  await page.getByLabel('Adicionar matéria').fill('Física');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByRole('button', { name: 'Prioridade: Física' }).click();
  await expect(page.getByRole('button', { name: 'Prioridade: Física' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Gerar plano com IA' }).click();

  await expect(
    page.getByRole('heading', { name: 'Plano do 1º semestre (simulado)' }),
  ).toBeVisible();
  await expect(page.getByText('Conteúdo gerado por inteligência artificial').first()).toBeVisible();
  await expect(page.getByText('0 de 5,5 h · 0%')).toBeVisible();
  const video = page.getByRole('link', { name: /Videoaula: velocidade média/ });
  await expect(video).toHaveAttribute(
    'href',
    'https://www.youtube.com/results?search_query=velocidade%20m%C3%A9dia%20aula%20ensino%20m%C3%A9dio',
  );
  await expect(video).toHaveAttribute('rel', 'noopener noreferrer');
  await expectAccessible(page);

  // Progresso: marca a primeira tarefa e o valor persiste após recarregar.
  await page.getByRole('checkbox', { name: /Velocidade média/ }).click();
  await expect(page.getByRole('checkbox', { name: /Velocidade média/ })).toBeChecked();
  await expect(page.getByText('2 de 5,5 h · 36%')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /Velocidade média/ })).toBeChecked();

  // Painel "Para hoje" mostra a próxima tarefa e leva à prova já preenchida.
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Para hoje' })).toBeVisible();
  await expect(page.getByText('Funções do 1º grau')).toBeVisible();
  await page.getByRole('link', { name: 'Treinar com prova' }).first().click();
  await expect(page.getByLabel('Tema')).toHaveValue('Funções do 1º grau');
  await expect(page.getByLabel('Matéria')).toHaveValue('Matemática');
  await expectAccessible(page);
  await page.goto('/study');
  await expect(page.getByRole('link', { name: 'Prova de Velocidade média' })).toBeVisible();

  // Explicação em streaming, renderizada só com formatos seguros.
  await page.getByRole('button', { name: 'Explicação de Velocidade média' }).click();
  const dialog = page.getByRole('dialog', { name: 'Física: Velocidade média' });
  await expect(dialog.getByText('Explicação pronta')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Ideia central' })).toBeVisible();
  await expect(dialog.getByText('simulado', { exact: true })).toHaveJSProperty('tagName', 'STRONG');
  await expectAccessible(page);

  // Slides de revisão.
  await dialog.getByRole('button', { name: 'Slides' }).click();
  await expect(dialog.getByText('Slide 1 de 3').first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Próximo' }).click();
  await expect(dialog.getByRole('heading', { name: 'Fórmula' })).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(dialog).toBeHidden();
});

test('@mobile botões do plano cabem na tela', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('fase3m'));
  await onboard(page, 'Nina Rocha');
  await page.goto('/study');
  await page.getByLabel('Período').fill('1º semestre de 2027');
  await page.getByLabel('Adicionar matéria').fill('Física');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByRole('button', { name: 'Gerar plano com IA' }).click();
  const exam = page.getByRole('link', { name: 'Prova de Velocidade média' });
  await expect(exam).toBeVisible();
  const box = await exam.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

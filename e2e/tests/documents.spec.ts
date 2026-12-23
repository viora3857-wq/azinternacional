import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

const PHOTO = fileURLToPath(new URL('../fixtures/boletim.png', import.meta.url));

test('aluno envia foto de documento, confere, salva e apaga', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('docs'));
  await onboard(page, 'Rui Campos');
  await page.goto('/profile');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  const form = page.getByRole('form', { name: 'Confira os dados' });
  await expect(form.getByLabel('Nome do curso, prova ou prêmio')).toHaveValue(
    'Olimpíada de Matemática (simulado)',
  );
  await expect(form.getByText('Peso alto')).toBeVisible();
  await expect(form.getByLabel('Data', { exact: true })).toHaveValue('2025-11-12');
  await expectAccessible(page);
  await form.getByLabel('Instituição').fill('Instituto Corrigido');
  await form.getByRole('button', { name: 'Salvar documento' }).click();
  await expect(page.getByText('Documento salvo.')).toBeVisible();
  await expect(page.getByText(/Instituto Corrigido · Medalha de prata/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: /^Excluir: Olimpíada/ }).click();
  await expect(page.getByText('Nenhum documento ainda')).toBeVisible();
});

test('comprovante oficial preenche o formulário de exames', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('docs2'));
  await onboard(page, 'Lia Prado');
  await page.route('**/api/achievements/analyze**', (r) =>
    r.fulfill({
      json: {
        readable: true,
        document: {
          kind: 'exam',
          title: 'TOEFL iBT',
          issuer: null,
          result: '104',
          hours: null,
          issuedOn: null,
          relevance: null,
          relevanceNote: null,
        },
        official: { kind: 'TOEFL', score: 104, takenOn: '2026-03-10' },
      },
    }),
  );
  await page.goto('/profile');
  await page.locator('input[type=file]').setInputFiles(PHOTO);
  await expect(page.getByText('Lemos a nota na foto.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Nota', { exact: true })).toHaveValue('104');
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByText('Credencial adicionada.')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'TOEFL' })).toBeVisible();
});

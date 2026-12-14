import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

const PHOTO = fileURLToPath(new URL('../fixtures/boletim.png', import.meta.url));

test('aluno junta dois boletins num só e apaga os originais', async ({ page, request }) => {
  await registerAndConfirm(page, request, uniqueEmail('merge'));
  await onboard(page, 'Rui Campos');
  await page.getByRole('link', { name: 'Boletim' }).first().click();

  for (const label of ['1º semestre', '2º semestre']) {
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await page.getByLabel('Nome deste boletim').fill(label);
    await page.getByRole('button', { name: 'Salvar boletim' }).click();
    await expect(page.getByRole('heading', { name: label })).toBeVisible();
  }

  const merge = page.getByRole('button', { name: 'Juntar boletins' });
  await expect(merge).toBeDisabled();
  await page.getByLabel('Marcar 1º semestre para juntar').check();
  await page.getByLabel('Marcar 2º semestre para juntar').check();
  await merge.click();

  await expect(page.getByRole('heading', { name: 'Confira o boletim unido' })).toBeVisible();
  await expect(page.getByLabel('Nota de Matemática no 6º período')).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Nome deste boletim').fill('Ano completo');
  await page.getByRole('button', { name: 'Salvar boletim' }).click();

  await expect(page.getByRole('heading', { name: 'Ano completo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1º semestre' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '2º semestre' })).toHaveCount(0);
});

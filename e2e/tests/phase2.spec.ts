import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { expectAccessible, onboard, registerAndConfirm, uniqueEmail } from './helpers';

const PHOTO = fileURLToPath(new URL('../fixtures/boletim.png', import.meta.url));

test.describe('Fase 2: boletim, faculdades e custo', () => {
  test('aluno envia boletim, acompanha faculdade e vê provas e custo', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('fase2');
    await registerAndConfirm(page, request, email);
    await onboard(page, 'Rui Campos');

    // 1. Boletim: envia foto, IA lê (simulada), aluno corrige e salva.
    await page.getByRole('link', { name: 'Boletim' }).first().click();
    await expect(page.getByRole('heading', { name: 'Boletim', level: 1 })).toBeVisible();
    await expectAccessible(page);
    await page.locator('input[type=file]').setInputFiles(PHOTO);
    await expect(page.getByRole('heading', { name: 'Confira as notas' })).toBeVisible();
    await expect(
      page.getByText('Conteúdo gerado por inteligência artificial', { exact: false }),
    ).toBeVisible();
    const fisica = page.getByLabel('Nota de Física no 1º período');
    await fisica.fill('9');
    await fisica.blur();
    await page.getByLabel('Nome deste boletim').fill('2º ano, 2026');
    await expectAccessible(page);
    await page.getByRole('button', { name: 'Salvar boletim' }).click();
    await expect(page.getByText('Boletim salvo.')).toBeVisible();
    await expect(page.getByRole('heading', { name: '2º ano, 2026' })).toBeVisible();

    // 2. Painel mostra o boletim salvo.
    await page.getByRole('link', { name: 'Painel' }).first().click();
    await expect(page.getByText('Último boletim: 2º ano, 2026')).toBeVisible();

    // 3. Faculdades: busca, acompanha; sem credencial a chance é ???.
    await page.getByRole('link', { name: 'Faculdades' }).first().click();
    await page.getByLabel('Curso ou instituição').fill('engenharia de computação');
    await page.getByRole('button', { name: 'Pesquisar' }).click();
    const first = page.getByRole('listitem').filter({ hasText: 'Universidade Exemplo' });
    await expect(first).toBeVisible();
    await expect(first.getByText('Faculdade de graça')).toBeVisible();
    await first.getByRole('button', { name: 'Acompanhar' }).click();
    // Agora ela está em duas listas (resultado e acompanhadas): basta conferir a primeira.
    await expect(first).toHaveCount(2);
    const followed = first.first();
    await expect(page.getByTestId('probability')).toHaveCount(0);
    await expect(followed.getByText('ENEM (peso maior em Matemática)')).toBeVisible();
    await expect(followed.getByText('OBMEP')).toBeVisible();
    await expect(followed.getByText('Auxílio permanência')).toBeVisible();
    await expect(page.getByText('Instituição pública: sem mensalidade.')).toBeVisible();
    await expectAccessible(page);

    // 4. Perfil acadêmico: registra credencial.
    await page.getByRole('link', { name: 'Perfil acadêmico' }).first().click();
    await expect(page.getByRole('heading', { name: 'Perfil acadêmico', level: 1 })).toBeVisible();
    await page.getByLabel('Nota', { exact: true }).fill('820');
    await page.getByLabel('Data do exame').fill('2025-11-10');
    await page.getByRole('button', { name: 'Adicionar' }).click();
    await expect(page.getByText('Credencial adicionada.')).toBeVisible();
    await expectAccessible(page);
    await page.getByRole('link', { name: 'Faculdades' }).first().click();

    // 5. Faculdade paga no exterior: calculadora de custo em 4 horizontes.
    await page.getByLabel('Curso ou instituição').fill('computer science');
    await page.getByRole('button', { name: 'Pesquisar' }).click();
    const abroad = page.getByRole('listitem').filter({ hasText: 'Example College' });
    await abroad.getByRole('button', { name: 'Acompanhar' }).click();
    const cost = page.getByRole('table', { name: 'Custo estimado' });
    await expect(cost).toContainText('US$');
    await expect(cost).toContainText('232.000');
  });
});

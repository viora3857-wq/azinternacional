import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { readSheet } from 'read-excel-file/node';
import {
  expectAccessible,
  linkFromOutbox,
  loginWithPassword,
  onboard,
  PASSWORD,
  registerAndConfirm,
  requestLogin,
  uniqueEmail,
} from './helpers';

test('escola importa planilha, confere diploma e baixa o Excel', async ({ browser, request }) => {
  const student = await (await browser.newContext()).newPage();
  const email = uniqueEmail('turma');
  await registerAndConfirm(student, request, email);
  await onboard(student, 'Nina Rocha');
  await student.goto('/profile');
  await student.getByRole('button', { name: 'Preencher sem foto' }).click();
  await student.getByLabel('Nome do curso, prova ou prêmio').fill('Curso de Robótica');
  await student.getByRole('button', { name: 'Salvar documento' }).click();
  await student.getByRole('button', { name: 'Pedir conferência: Curso de Robótica' }).click();
  await expect(student.getByText('Aguardando a escola')).toBeVisible();
  await expectAccessible(student);

  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByRole('button', { name: 'Receber link de acesso por e-mail' }).click();
  await requestLogin(page, 'admin@escola.example');
  await page.goto(await linkFromOutbox(request, 'admin@escola.example', 'magic_link'));
  await page.waitForURL(/dashboard|onboarding/);
  if (page.url().includes('onboarding')) await onboard(page, 'Direção');
  await page.goto('/admin');

  // Modelo baixado abre como Excel de verdade.
  const [template] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Baixar modelo' }).click(),
  ]);
  expect((await readSheet(await readFile(await template.path())))[0]).toEqual(['E-mail', 'Turma']);

  const fresh = `nova.${Date.now()}@gmail.com`;
  const input = page.locator('input[type=file][accept*=csv]');
  await input.setInputFiles({
    name: 'alunos.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Nome;E-mail;Turma\nNina;${email};3A\nOutra;${fresh};3A\nErro;xx;3A\n`),
  });
  await expect(page.getByText('2 alunos encontrados, 2 com turma')).toBeVisible();
  await expect(page.getByText(/1 linhas ignoradas/)).toBeVisible();
  await page.getByRole('button', { name: 'Liberar alunos', exact: true }).click();
  await expect(page.getByText('1 liberados, 1 já cadastrados.')).toBeVisible();

  // .xlsx também é lido no navegador.
  await input.setInputFiles(
    await template.path().then(async (p) => ({
      name: 'modelo.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await readFile(p),
    })),
  );
  await expect(page.getByText('1 alunos encontrados, 1 com turma')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('button', { name: 'Confere: Curso de Robótica' }).first().click();
  await expect(page.getByText('Nenhum pedido no momento.')).toBeVisible();

  await page.getByRole('combobox', { name: /^Turma/ }).selectOption('3A');
  await expectAccessible(page);
  await page.screenshot({ path: 'test-results/school-panel.png', fullPage: true });
  const [sheet] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Baixar Excel' }).click(),
  ]);
  const table = await readSheet(await readFile(await sheet.path()));
  expect(table[0]!.slice(0, 3)).toEqual(['Nome', 'E-mail', 'Turma']);
  expect(table.slice(1).map((r) => r[1])).toContain(email);
  expect(table.slice(1).every((r) => r[2] === '3A')).toBe(true);

  await student.reload();
  await expect(student.getByText('Verificado pela escola')).toBeVisible();

  // Logo: reduzido no navegador e mostrado a todos da escola.
  const logo = page.getByRole('img', { name: 'Logo: Colégio Demonstração' });
  await page.getByLabel('Escolher logo').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 900, height: 300 } }),
  });
  await expect(logo.first()).toBeVisible();
  expect(await logo.first().evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(480);
  await student.reload();
  await expect(student.getByRole('img', { name: /^Logo:/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Remover logo' }).click();
  await expect(logo).toHaveCount(0);

  // Quem vira professor sai da conta e volta vendo só as turmas dele.
  await page.getByRole('button', { name: 'Definir como professor: Nina Rocha' }).click();
  await page.getByRole('checkbox', { name: '3A' }).check();
  await expectAccessible(page);
  await page.screenshot({ path: 'test-results/teacher-editor.png', fullPage: true });
  await page.getByRole('button', { name: 'Salvar turmas' }).click();
  await expect(page.getByText('Turmas: 3A')).toBeVisible();
  await student.goto('/admin');
  await expect(student).toHaveURL(/login/);
  await loginWithPassword(student, email, PASSWORD);
  await student.getByRole('link', { name: 'Minhas turmas' }).first().click();
  await expect(student.getByRole('heading', { name: 'Minhas turmas', level: 1 })).toBeVisible();
});

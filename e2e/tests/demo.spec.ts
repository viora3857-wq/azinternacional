import { expect, test } from '@playwright/test';
import { expectAccessible, linkFromOutbox, requestLogin } from './helpers';

test('owner cria a demonstração e a mostra como coordenação e como aluno', async ({
  page,
  request,
}) => {
  await requestLogin(page, 'owner@az.example');
  await page.goto(await linkFromOutbox(request, 'owner@az.example', 'magic_link'));
  await expect(page).toHaveURL(/dashboard/);
  await page.goto('/admin');
  await page.getByRole('button', { name: /Criar demonstração|Restaurar dados/ }).click();
  const asAdmin = page.getByRole('button', { name: 'Ver como coordenação' });
  await expect(asAdmin).toBeEnabled();
  await expectAccessible(page);

  await asAdmin.click();
  await expect(page.getByText('Demonstração com dados fictícios')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Painel da escola', level: 1 })).toBeVisible();
  await expect(page.getByText('marina.duarte@demo.example').first()).toBeVisible();
  await expectAccessible(page);
  await page.screenshot({ path: 'test-results/demo-admin.png', fullPage: true });

  await page.getByRole('button', { name: 'Ver como aluno' }).click();
  await expect(page.getByRole('heading', { name: /Marina Duarte/, level: 1 })).toBeVisible();
  for (const path of [
    '/report-card',
    '/study',
    '/exams',
    '/guidance',
    '/profile',
    '/universities',
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.goto('/dashboard');
  await expectAccessible(page);
  await page.screenshot({ path: 'test-results/demo-student.png', fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBe(0);
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestCtx, login, onboardAdult, uniqueStudentEmail, type TestCtx } from './helpers';

let ctx: TestCtx;
beforeAll(() => {
  ctx = createTestCtx();
});
afterAll(() => ctx.close());

async function activeStudent() {
  const { c } = await login(ctx, uniqueStudentEmail());
  await onboardAdult(c);
  return c;
}

const PLAN_REQ = {
  semester: '1º semestre 2027',
  goal: 'Engenharia na USP',
  weeklyHours: 6,
  weeks: 4,
  subjects: ['Física', 'Matemática'],
  priority: ['Física'],
};

/** Junta os trechos {"d"} de uma resposta SSE e devolve o texto + o evento final. */
function readSse(raw: string) {
  let text = '';
  let end: string | null = null;
  for (const block of raw.split('\n\n')) {
    const event = /^event: (\w+)/m.exec(block)?.[1];
    const data = /^data: (.*)$/m.exec(block)?.[1];
    if (event) end = `${event}:${data}`;
    else if (data) text += (JSON.parse(data) as { d: string }).d;
  }
  return { text, end };
}

describe('planos de estudo', () => {
  it('gera com IA (validado), salva, lista e registra progresso', async () => {
    const c = await activeStudent();
    const created = (await c.post('/api/study/plans', PLAN_REQ).expect(201)).body;
    expect(created.plan.weeks.map((w: { week: number }) => w.week)).toEqual([1, 2]);
    expect(created.done).toEqual([]);
    const sys = ctx.ai!.calls.at(-1)!.messages[0]!.content as string;
    expect(sys).toContain('[task:study_plan]');
    // O pedido do aluno vai como dado, separado da instrução.
    expect(JSON.stringify(ctx.ai!.calls.at(-1)!.messages[1])).toContain('<dados>');

    await c.patch(`/api/study/plans/${created.id}`, { done: ['1-0', '1-0', '2-0'] }).expect(204);
    const list = (await c.get('/api/study/plans').expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].done.sort()).toEqual(['1-0', '2-0']);

    await c.patch(`/api/study/plans/${created.id}`, { done: ['x'] }).expect(400);
  });

  it('valida o pedido e não deixa mexer no plano de outro aluno', async () => {
    const a = await activeStudent();
    const b = await activeStudent();
    await a.post('/api/study/plans', { ...PLAN_REQ, weeklyHours: 100 }).expect(400);
    const plan = (await a.post('/api/study/plans', PLAN_REQ).expect(201)).body;
    await b.patch(`/api/study/plans/${plan.id}`, { done: ['1-0'] }).expect(404);
    await b.agent
      .delete(`/api/study/plans/${plan.id}`)
      .set('Origin', 'http://localhost:5173')
      .expect(404);
    expect((await b.get('/api/study/plans').expect(200)).body.items).toEqual([]);
    await a.agent
      .delete(`/api/study/plans/${plan.id}`)
      .set('Origin', 'http://localhost:5173')
      .expect(204);
  });

  it('resposta da IA fora do formato vira erro amigável, nunca plano inválido', async () => {
    const c = await activeStudent();
    ctx.ai!.queue.push('{"title":"x"}', 'não é json', '{"weeks":[]}');
    const res = await c.post('/api/study/plans', PLAN_REQ).expect(502);
    expect(res.body.error.code).toBe('AI_FAILED');
    expect((await c.get('/api/study/plans').expect(200)).body.items).toEqual([]);
  });
});

describe('slides de revisão', () => {
  it('valida o formato e reaproveita o cache para o mesmo tópico', async () => {
    const c = await activeStudent();
    const topic = { subject: 'Física', topic: `Velocidade média ${Date.now()}` };
    const before = ctx.ai!.calls.length;
    const first = (await c.post('/api/study/slides', topic).expect(200)).body;
    expect(first.slides.length).toBeGreaterThanOrEqual(3);
    await c.post('/api/study/slides', topic).expect(200);
    expect(ctx.ai!.calls.length - before).toBe(1);
  });
});

describe('explicação em streaming', () => {
  it('envia o texto em pedaços (SSE), termina com done e usa cache na 2ª vez', async () => {
    const c = await activeStudent();
    const topic = { subject: 'Física', topic: `MRU ${Date.now()}` };
    const res = await c.post('/api/study/explain', topic).expect(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    const { text, end } = readSse(res.text);
    expect(text).toContain('## Ideia central');
    expect(end).toBe('done:{}');

    const before = ctx.ai!.calls.length;
    const again = readSse((await c.post('/api/study/explain', topic).expect(200)).text);
    expect(again.text).toBe(text);
    expect(ctx.ai!.calls.length).toBe(before);
  });

  it('falha antes de começar: tenta 3 vezes e devolve erro JSON', async () => {
    const c = await activeStudent();
    ctx.ai!.streamQueue.push([], [], []);
    const res = await c
      .post('/api/study/explain', { subject: 'Química', topic: `Mol ${Date.now()}` })
      .expect(502);
    expect(res.body.error.code).toBe('AI_FAILED');
  });

  it('texto curto demais depois de começar: encerra com evento de erro e não entra no cache', async () => {
    const c = await activeStudent();
    const topic = { subject: 'Química', topic: `Ligações ${Date.now()}` };
    ctx.ai!.streamQueue.push(['curto']);
    const { end } = readSse((await c.post('/api/study/explain', topic).expect(200)).text);
    expect(end).toBe('error:{"code":"AI_FAILED"}');
    const again = readSse((await c.post('/api/study/explain', topic).expect(200)).text);
    expect(again.end).toBe('done:{}');
  });

  it('exige login', async () => {
    const { client } = await import('./helpers');
    await client(ctx.app).post('/api/study/explain', { subject: 'a', topic: 'b' }).expect(401);
  });
});

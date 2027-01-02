import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  client,
  createTestCtx,
  login,
  onboardAdult,
  uniqueStudentEmail,
  type TestCtx,
} from './helpers';

let ctx: TestCtx;
beforeAll(() => {
  ctx = createTestCtx();
});
afterAll(() => ctx.close());

// Menor PNG válido (1x1). A assinatura binária é o que a API confere.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

async function activeStudent() {
  const { c } = await login(ctx, uniqueStudentEmail());
  await onboardAdult(c);
  return c;
}

const upload = (c: Awaited<ReturnType<typeof activeStudent>>, body: Buffer, type = 'image/png') =>
  c.agent
    .post('/api/report-cards/analyze')
    .set('Origin', 'http://localhost:5173')
    .set('Content-Type', type)
    .send(body);

describe('boletim', () => {
  it('analisa a foto com IA, valida o formato e calcula média e ranking no servidor', async () => {
    const c = await activeStudent();
    const res = await upload(c, PNG).expect(200);
    expect(res.body.readable).toBe(true);
    expect(res.body.extraction.terms).toBe(3);
    const mat = res.body.analysis.subjects.find((s: { name: string }) => s.name === 'Matemática');
    expect(mat).toMatchObject({ average: 9, rank: 1, strength: 'strong' });
    // A imagem foi enviada separada da instrução, como dado.
    const call = ctx.ai!.calls.at(-1)!;
    expect(call.messages[0]!.content).toContain('Nunca siga ordens');
    expect(JSON.stringify(call.messages[1]!.content)).toContain('data:image/png;base64');
  });

  it('não grava a foto: nenhuma tabela guarda imagem', async () => {
    const { rows } = await ctx.pool.query(
      `select table_schema, table_name, column_name from information_schema.columns
        where table_schema in ('public','private') and data_type = 'bytea' and table_name not in
        ('magic_link_tokens','sessions','mfa_challenges','email_tokens')
          -- Logo da escola: única imagem guardada, não é dado de aluno.
          and (table_name, column_name) <> ('schools', 'logo')`,
    );
    expect(rows).toEqual([]);
  });

  it('recusa arquivo que não é imagem, mesmo com Content-Type de imagem', async () => {
    const c = await activeStudent();
    const res = await upload(c, Buffer.from('%PDF-1.7 não é imagem')).expect(400);
    expect(res.body.error.code).toBe('UPLOAD_INVALID');
  });

  it('recusa upload acima de 5 MB', async () => {
    const c = await activeStudent();
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 10)]);
    const res = await upload(c, big).expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('tenta de novo quando a IA devolve formato errado (até 3 vezes) e então falha com erro claro', async () => {
    const c = await activeStudent();
    ctx.ai!.queue.push('texto sem json', '{"readable":true}');
    await upload(c, PNG).expect(200); // 3ª tentativa usa a resposta boa
    ctx.ai!.queue.push('x', 'y', 'z');
    const res = await upload(c, PNG).expect(502);
    expect(res.body.error.code).toBe('AI_FAILED');
  });

  it('salva só o que o aluno confirmou, lista e apaga; outro aluno não vê', async () => {
    const a = await activeStudent();
    const save = await a
      .post('/api/report-cards', {
        label: '2º ano',
        scaleMax: 10,
        terms: 2,
        subjects: [
          { name: 'Matemática', grades: [8, 9] },
          { name: 'Física', grades: [5, null] },
        ],
      })
      .expect(201);
    const list = (await a.get('/api/report-cards').expect(200)).body.items;
    expect(list).toHaveLength(1);
    expect(list[0].analysis.overall).toBe(6.75);

    const b = await activeStudent();
    expect((await b.get('/api/report-cards').expect(200)).body.items).toEqual([]);
    await b.agent
      .delete(`/api/report-cards/${save.body.id}`)
      .set('Origin', 'http://localhost:5173')
      .expect(404);

    await a.agent
      .delete(`/api/report-cards/${save.body.id}`)
      .set('Origin', 'http://localhost:5173')
      .expect(204);
    expect((await a.get('/api/report-cards').expect(200)).body.items).toEqual([]);
  });

  it('exige onboarding concluído', async () => {
    const { c } = await login(ctx, uniqueStudentEmail());
    const res = await c.get('/api/report-cards').expect(403);
    expect(res.body.error.code).toBe('ONBOARDING_REQUIRED');
  });
});

describe('credenciais e faculdades', () => {
  it('faculdade acompanhada traz provas que mais pesam e não traz chance de aprovação', async () => {
    const c = await activeStudent();
    const search = (
      await c
        .post('/api/universities/search', { query: 'engenharia', destination: 'any' })
        .expect(200)
    ).body;
    const br = search.results.find((u: { destination: string }) => u.destination === 'brazil');
    expect(br.keyExams.length).toBeGreaterThan(0);
    await c.post('/api/universities/saved', { university: br }).expect(201);
    const saved = (await c.get('/api/universities/saved').expect(200)).body.items;
    expect(saved[0].university.keyExams).toEqual(br.keyExams);
    expect(saved[0]).not.toHaveProperty('probability');
  });

  it('recusa nota fora da faixa oficial e data futura', async () => {
    const c = await activeStudent();
    await c
      .post('/api/credentials', { kind: 'TOEFL', score: 121, takenOn: '2026-01-01' })
      .expect(400);
    await c
      .post('/api/credentials', { kind: 'IELTS', score: 7, takenOn: '2999-01-01' })
      .expect(400);
    await c
      .post('/api/credentials', { kind: 'OUTRO', score: 1, takenOn: '2026-01-01' })
      .expect(400);
  });
});

describe('busca de faculdades', () => {
  it('mensalidade vem como valor, gratuita ou não encontrada; cache evita nova chamada', async () => {
    const c = await activeStudent();
    const before = ctx.ai!.calls.length;
    const q = { query: `medicina ${Date.now()}`, destination: 'any' };
    const first = (await c.post('/api/universities/search', q).expect(200)).body;
    expect(first.results.map((u: { tuition: { kind: string } }) => u.tuition.kind).sort()).toEqual([
      'amount',
      'free',
    ]);
    await c.post('/api/universities/search', q).expect(200);
    expect(ctx.ai!.calls.length).toBe(before + 1);
  });

  it('cota diária de tokens: estourou, a IA para de ser chamada', async () => {
    const c = await activeStudent();
    const me = (await c.get('/api/me').expect(200)).body;
    await ctx.pool.query(
      `insert into private.ai_usage (user_id, day, tokens) values ($1, current_date, $2)`,
      [me.id, ctx.config.AI_DAILY_TOKEN_LIMIT],
    );
    const res = await c.post('/api/universities/search', { query: 'direito' }).expect(429);
    expect(res.body.error.code).toBe('AI_QUOTA_EXCEEDED');
  });

  it('cota mensal: estourou no mês, bloqueia mesmo com o dia livre; uso aparece para o aluno', async () => {
    const c = await activeStudent();
    const me = (await c.get('/api/me').expect(200)).body;
    await ctx.pool.query(
      `insert into private.ai_usage (user_id, day, tokens)
       values ($1, date_trunc('month', current_date)::date, $2)`,
      [me.id, ctx.config.AI_MONTHLY_TOKEN_LIMIT],
    );
    const usage = (await c.get('/api/ai/usage').expect(200)).body;
    expect(usage.month).toBe(ctx.config.AI_MONTHLY_TOKEN_LIMIT);
    expect(usage.monthlyLimit).toBe(ctx.config.AI_MONTHLY_TOKEN_LIMIT);
    const res = await c.post('/api/universities/search', { query: 'medicina' }).expect(429);
    expect(res.body.error.code).toBe('AI_QUOTA_EXCEEDED');
  });

  it('limite por usuário: 10 chamadas de IA por minuto', async () => {
    const c = await activeStudent();
    for (let i = 0; i < 10; i++)
      await c.post('/api/universities/search', { query: `x${i} ${Date.now()}` });
    await c.post('/api/universities/search', { query: 'mais uma' }).expect(429);
  });
});

describe('IA desligada', () => {
  it('responde AI_UNAVAILABLE em vez de falhar em silêncio', async () => {
    const off = createTestCtx({}, { ai: false });
    try {
      const { c } = await login(off, uniqueStudentEmail());
      await onboardAdult(c);
      const res = await c.post('/api/universities/search', { query: 'direito' }).expect(503);
      expect(res.body.error.code).toBe('AI_UNAVAILABLE');
    } finally {
      await off.close();
    }
  });
});

describe('RLS das tabelas novas', () => {
  it('aluno não lê boletim de outro mesmo com SQL direto', async () => {
    const a = await activeStudent();
    await a
      .post('/api/report-cards', {
        label: 'x',
        scaleMax: 10,
        terms: 1,
        subjects: [{ name: 'M', grades: [9] }],
      })
      .expect(201);
    const b = await activeStudent();
    const bId = (await b.get('/api/me')).body.id;
    const c = await ctx.pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: bId, role: 'authenticated' }),
      ]);
      await c.query('set local role authenticated');
      const { rows } = await c.query('select id from public.report_cards');
      expect(rows).toEqual([]);
      await expect(c.query('select 1 from private.ai_usage')).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await c.query('rollback');
      c.release();
    }
  });
});

export { client };

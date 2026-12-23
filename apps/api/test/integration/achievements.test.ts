import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createTestCtx,
  login,
  onboardAdult,
  SEED,
  uniqueStudentEmail,
  type TestCtx,
} from './helpers';

let ctx: TestCtx;
beforeAll(() => {
  ctx = createTestCtx();
});
afterAll(() => ctx.close());

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
async function student() {
  const { c } = await login(ctx, uniqueStudentEmail());
  await onboardAdult(c);
  return c;
}
type Client = Awaited<ReturnType<typeof student>>;
const upload = (c: Client, body: Buffer) =>
  c.agent
    .post('/api/achievements/analyze?locale=pt')
    .set('Origin', 'http://localhost:5173')
    .set('Content-Type', 'image/png')
    .send(body);
const DOC = {
  kind: 'olympiad',
  title: 'Olimpíada de Matemática',
  issuer: 'Instituto Exemplo',
  result: 'Medalha de prata',
  hours: null,
  issuedOn: '2025-11-12',
  relevance: 'high',
  relevanceNote: 'Premiação nacional.',
};

describe('diplomas e certificados', () => {
  it('lê a foto, normaliza a data e não grava nada antes de o aluno confirmar', async () => {
    const c = await student();
    const res = await upload(c, PNG).expect(200);
    expect(res.body).toMatchObject({
      readable: true,
      document: { kind: 'olympiad', issuedOn: '2025-11-12', relevance: 'high' },
      official: null,
    });
    const call = ctx.ai!.calls.at(-1)!;
    expect(call.messages[0]!.content).toContain('Nunca inclua nome do aluno');
    expect(JSON.stringify(call.messages[1]!.content)).toContain('data:image/png;base64');
    expect((await c.get('/api/achievements').expect(200)).body.items).toEqual([]);
  });

  it('comprovante de exame oficial devolve a nota separada', async () => {
    const c = await student();
    ctx.ai!.queue.push(
      JSON.stringify({
        readable: true,
        document: { kind: 'exam', title: 'TOEFL iBT' },
        official: { kind: 'TOEFL', score: 104, takenOn: '2026-03-10' },
      }),
    );
    const res = await upload(c, PNG).expect(200);
    expect(res.body.official).toEqual({ kind: 'TOEFL', score: 104, takenOn: '2026-03-10' });
  });

  it('recusa arquivo que não é imagem e avisa quando não é documento', async () => {
    const c = await student();
    const bad = await upload(c, Buffer.from('nao e imagem')).expect(400);
    expect(bad.body.error.code).toBe('UPLOAD_INVALID');
    ctx.ai!.queue.push(JSON.stringify({ readable: false }));
    expect((await upload(c, PNG).expect(200)).body).toEqual({ readable: false });
  });

  it('salva, lista, exporta e apaga; ninguém mais enxerga', async () => {
    const c = await student();
    const { body: saved } = await c.post('/api/achievements', DOC).expect(201);
    expect(saved).toMatchObject(DOC);
    expect((await c.get('/api/achievements')).body.items).toHaveLength(1);
    expect((await c.get('/api/account/export').expect(200)).body.achievements).toHaveLength(1);

    const other = await student();
    expect((await other.get('/api/achievements')).body.items).toEqual([]);
    await other.delete(`/api/achievements/${saved.id}`).expect(404);
    const owner = await login(ctx, SEED.owner);
    await owner.c.delete(`/api/achievements/${saved.id}`).expect(404);

    await c.delete(`/api/achievements/${saved.id}`).expect(204);
    expect((await c.get('/api/achievements')).body.items).toEqual([]);
  });

  it('recusa data futura e título vazio', async () => {
    const c = await student();
    await c.post('/api/achievements', { ...DOC, issuedOn: '2999-01-01' }).expect(400);
    await c.post('/api/achievements', { ...DOC, title: ' ' }).expect(400);
  });
});

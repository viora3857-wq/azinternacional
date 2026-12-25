import {
  ACHIEVEMENTS_MAX,
  achievementInputSchema,
  documentExtractionSchema,
  normalizeDocumentDraft,
  type AchievementRecord,
} from '@az/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireActiveAccount } from '../../middleware/auth';
import type { AiService } from '../ai/ai.service';
import { audit } from '../audit/audit';
import { imageDataUrl, rawImage } from './image-upload';

const INSTRUCTIONS = `Você lê a foto de um documento acadêmico de um estudante do ensino médio: diploma, certificado de curso, resultado de olimpíada ou comprovante de nota em prova.
Devolva JSON: {"readable": boolean, "document": {"kind": "diploma"|"certificate"|"olympiad"|"exam"|"other", "title": string, "issuer": string|null, "result": string|null, "hours": inteiro|null, "issuedOn": "YYYY-MM-DD"|null, "relevance": "high"|"medium"|"low", "relevanceNote": string}, "official": {"kind": "ENEM"|"TOEFL"|"IELTS"|"CAMBRIDGE"|"SAT", "score": number, "takenOn": "YYYY-MM-DD"|null} | null}.
- "readable": false se a imagem não for um documento desse tipo ou não der para ler; nesse caso devolva só {"readable": false}.
- "title": nome do curso, prova ou premiação. "issuer": instituição que emitiu. "result": nota, medalha, nível ou classificação como está escrito. "hours": carga horária.
- "issuedOn": só se dia, mês e ano estiverem no documento; senão null.
- "relevance": quanto esse resultado costuma pesar em candidaturas a faculdades no Brasil ou no exterior. Seja realista: participação simples e cursos livres curtos são "low"; premiação nacional ou nota alta em exame reconhecido é "high". "relevanceNote": uma frase curta com o motivo, no idioma indicado em "idioma".
- "official": preencha só se for o resultado oficial de um desses cinco exames, com a nota total (no ENEM, a média das cinco notas); senão null.
- Não invente dados: o que não estiver no documento é null.
- Nunca inclua nome do aluno, CPF, RG, número de inscrição, data de nascimento ou qualquer outro dado pessoal em nenhum campo.`;

const COLUMNS = `id, kind, title, issuer, result, hours, to_char(issued_on, 'YYYY-MM-DD') as "issuedOn",
  relevance, relevance_note as "relevanceNote", verification, created_at as "createdAt"`;

/** Diplomas, certificados e resultados: leitura por foto, revisão do aluno e lista. */
export function achievementsRouter(deps: AppDeps, ai: AiService, aiLimit: RequestHandler): Router {
  const r = Router();
  r.use(requireActiveAccount);

  /** A foto fica só em memória durante a chamada; o resultado volta para o aluno conferir. */
  r.post('/analyze', aiLimit, rawImage, async (req, res) => {
    const auth = authOf(req);
    const image = imageDataUrl(req.body);
    const { locale } = parseInput(
      z.object({ locale: z.enum(['pt', 'en', 'es']).default('pt') }),
      req.query,
    );
    const extraction = await ai.runJson({
      userId: auth.userId,
      tier: 'strong',
      task: 'document',
      instructions: INSTRUCTIONS,
      data: { pedido: 'Extraia os dados do documento da imagem anexa.', idioma: locale },
      images: [image],
      schema: z.preprocess(normalizeDocumentDraft, documentExtractionSchema),
      maxTokens: 1200,
    });
    await deps.db.system((c) =>
      audit(c, { actorId: auth.userId, action: 'document.analyzed', ipHash: req.ipHash }),
    );
    res.json(extraction);
  });

  r.get('/', async (req, res) => {
    const auth = authOf(req);
    const items = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query<AchievementRecord>(
            `select ${COLUMNS} from public.achievements where user_id = $1
             order by issued_on desc nulls last, created_at desc`,
            [auth.userId],
          )
        ).rows,
    );
    res.json({ items });
  });

  r.post('/', async (req, res) => {
    const auth = authOf(req);
    const v = parseInput(achievementInputSchema, req.body);
    if (v.issuedOn && v.issuedOn > new Date().toISOString().slice(0, 10)) {
      throw new AppError('VALIDATION_FAILED', { fields: ['issuedOn'] });
    }
    const row = await deps.db.asUser(auth.userId, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        'select count(*)::int as n from public.achievements where user_id = $1',
        [auth.userId],
      );
      if (rows[0]!.n >= ACHIEVEMENTS_MAX) {
        throw new AppError('VALIDATION_FAILED', { fields: ['limit'] });
      }
      return (
        await c.query<AchievementRecord>(
          `insert into public.achievements
             (user_id, kind, title, issuer, result, hours, issued_on, relevance, relevance_note)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${COLUMNS}`,
          [
            auth.userId,
            v.kind,
            v.title,
            v.issuer,
            v.result,
            v.hours,
            v.issuedOn,
            v.relevance,
            v.relevanceNote,
          ],
        )
      ).rows[0]!;
    });
    res.status(201).json(row);
  });

  /** O aluno autoriza a escola a ver este documento e conferir com o original. */
  r.post('/:id/verification', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    await deps.db.system(async (c) => {
      const done = await c.query(
        `update public.achievements set verification = 'requested', verified_at = null, verified_by = null
          where id = $1 and user_id = $2 and verification in ('none', 'rejected')`,
        [id, auth.userId],
      );
      if (!done.rowCount) throw new AppError('NOT_FOUND');
      await audit(c, {
        actorId: auth.userId,
        action: 'document.verification_requested',
        targetType: 'achievement',
        targetId: id,
        ipHash: req.ipHash,
      });
    });
    res.status(204).end();
  });

  r.delete('/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(z.object({ id: z.uuid() }), req.params);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) =>
        (
          await c.query('delete from public.achievements where id = $1 and user_id = $2', [
            id,
            auth.userId,
          ])
        ).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  return r;
}

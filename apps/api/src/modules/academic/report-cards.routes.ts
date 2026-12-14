import {
  analyzeReportCard,
  reportCardExtractionSchema,
  reportCardSaveSchema,
  type ReportCardRecord,
  type ReportCardSubject,
} from '@az/shared';
import express, { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../deps';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireActiveAccount } from '../../middleware/auth';
import { audit } from '../audit/audit';
import type { AiService } from '../ai/ai.service';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Confere a assinatura binária: não confia só no Content-Type enviado. */
export function detectImageType(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buf.length > 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const INSTRUCTIONS = `Você lê a foto de um boletim escolar do ensino médio e extrai as notas.
Devolva JSON: {"readable": boolean, "scaleMax": number, "terms": number, "subjects": [{"name": string, "grades": [number|null]}]}.
- "readable": false se a imagem não for um boletim legível; nesse caso devolva scaleMax 10, terms 1 e subjects [{"name":"-","grades":[null]}].
- "scaleMax": nota máxima da escala (10, 100...). "terms": número de períodos (bimestres/trimestres) com coluna no boletim.
- Cada disciplina tem exatamente "terms" notas, na ordem dos períodos; use null para nota ausente.
- Não invente notas. Não inclua nome do aluno, escola ou qualquer outro dado pessoal.`;

const idParam = z.object({ id: z.uuid() });

interface Row {
  id: string;
  label: string;
  scale_max: string;
  terms: number;
  subjects: ReportCardSubject[];
  created_at: Date;
}
const toRecord = (r: Row): ReportCardRecord => ({
  id: r.id,
  label: r.label,
  scaleMax: Number(r.scale_max),
  terms: r.terms,
  subjects: r.subjects,
  createdAt: r.created_at.toISOString(),
});

export function reportCardsRouter(
  deps: AppDeps,
  ai: AiService,
  aiLimit: express.RequestHandler,
): Router {
  const r = Router();
  r.use(requireActiveAccount);

  /**
   * Analisa a foto. A imagem fica só em memória durante a chamada e é descartada em seguida:
   * nada da foto é gravado. O resultado volta para o aluno revisar antes de salvar.
   */
  r.post(
    '/analyze',
    aiLimit,
    express.raw({ type: IMAGE_TYPES, limit: MAX_UPLOAD_BYTES }),
    async (req, res) => {
      const auth = authOf(req);
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError('UPLOAD_INVALID');
      const type = detectImageType(body);
      if (!type) throw new AppError('UPLOAD_INVALID');

      const extraction = await ai.runJson({
        userId: auth.userId,
        tier: 'strong',
        task: 'report_card',
        instructions: INSTRUCTIONS,
        data: { pedido: 'Extraia as notas do boletim da imagem anexa.' },
        images: [`data:${type};base64,${body.toString('base64')}`],
        schema: reportCardExtractionSchema,
        maxTokens: 2000,
      });
      await deps.db.system((c) =>
        audit(c, { actorId: auth.userId, action: 'report_card.analyzed', ipHash: req.ipHash }),
      );
      if (!extraction.readable) {
        res.json({ readable: false });
        return;
      }
      // Normaliza: cada disciplina com exatamente "terms" notas.
      const subjects = extraction.subjects.map((s) => ({
        name: s.name,
        grades: Array.from({ length: extraction.terms }, (_, i) => s.grades[i] ?? null),
      }));
      res.json({
        readable: true,
        extraction: { scaleMax: extraction.scaleMax, terms: extraction.terms, subjects },
        analysis: analyzeReportCard({ scaleMax: extraction.scaleMax, subjects }),
      });
    },
  );

  r.get('/', async (req, res) => {
    const auth = authOf(req);
    const rows = await deps.db.asUser(auth.userId, async (c) => {
      const { rows } = await c.query<Row>(
        `select id, label, scale_max, terms, subjects, created_at from public.report_cards
          where user_id = $1 order by created_at desc limit 50`,
        [auth.userId],
      );
      return rows;
    });
    res.json({
      items: rows.map((row) => {
        const rec = toRecord(row);
        return { ...rec, analysis: analyzeReportCard(rec) };
      }),
    });
  });

  r.post('/', async (req, res) => {
    const auth = authOf(req);
    const input = parseInput(reportCardSaveSchema, req.body);
    const row = await deps.db.asUser(auth.userId, async (c) => {
      const { rows } = await c.query<Row>(
        `insert into public.report_cards (user_id, label, scale_max, terms, subjects)
         values ($1, $2, $3, $4, $5) returning id, label, scale_max, terms, subjects, created_at`,
        [auth.userId, input.label, input.scaleMax, input.terms, JSON.stringify(input.subjects)],
      );
      return rows[0]!;
    });
    res.status(201).json(toRecord(row));
  });

  r.delete('/:id', async (req, res) => {
    const auth = authOf(req);
    const { id } = parseInput(idParam, req.params);
    const n = await deps.db.asUser(
      auth.userId,
      async (c) => (await c.query('delete from public.report_cards where id = $1', [id])).rowCount,
    );
    if (!n) throw new AppError('NOT_FOUND');
    res.status(204).end();
  });

  return r;
}

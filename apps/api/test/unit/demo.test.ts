import {
  achievementInputSchema,
  credentialInputSchema,
  essayRequestSchema,
  essayResultFor,
  examRequestSchema,
  examResultSchema,
  generatedExamSchema,
  reportCardSaveSchema,
  studyPlanRequestSchema,
  studyPlanSchema,
  studyProgressSchema,
  universitySchema,
  vocationalResultSchema,
  vocationalTurnSchema,
} from '@az/shared';
import { describe, expect, it } from 'vitest';
import { DEMO_LOGINS, DEMO_STUDENTS } from '../../src/modules/demo/demo-data';

describe('dados da demonstração', () => {
  it('passam pelos mesmos schemas dos dados reais', () => {
    for (const s of DEMO_STUDENTS) {
      s.reportCards.forEach((r) => reportCardSaveSchema.parse(r));
      for (const e of s.exams) {
        examRequestSchema.parse(e.request);
        generatedExamSchema.parse(e.exam);
        examResultSchema.parse(e.result);
        expect(e.answers).toHaveLength(e.exam.questions.length);
      }
      for (const p of s.plans) {
        studyPlanRequestSchema.parse(p.request);
        studyPlanSchema.parse(p.plan);
        studyProgressSchema.parse({ done: p.done });
      }
      for (const e of s.essays) {
        essayRequestSchema.parse(e.request);
        essayResultFor(e.request.kind).parse(e.result);
      }
      for (const v of s.vocational) {
        v.turns.forEach((x) => vocationalTurnSchema.parse(x));
        vocationalResultSchema.parse(v.result);
      }
      s.achievements.forEach((a) => achievementInputSchema.parse({ ...a, issuedOn: '2026-01-01' }));
      s.credentials.forEach((c) => credentialInputSchema.parse({ ...c, takenOn: '2026-01-01' }));
      s.universities.forEach((u) => universitySchema.parse(u));
    }
  });

  it('só usa o domínio reservado, sem repetir, e o aluno da apresentação existe', () => {
    const emails = DEMO_STUDENTS.map((s) => s.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((e) => e.endsWith('@demo.example'))).toBe(true);
    expect(emails).toContain(DEMO_LOGINS.student);
  });
});

import { describe, expect, it } from 'vitest';
import { documentExtractionSchema, normalizeDate, normalizeDocumentDraft } from '../achievements';

const parse = (v: unknown) => documentExtractionSchema.safeParse(normalizeDocumentDraft(v));

describe('leitura de documentos', () => {
  it('normaliza datas e não inventa dia quando só há o ano', () => {
    expect(normalizeDate('5/3/2025')).toBe('2025-03-05');
    expect(normalizeDate('2025-03-05')).toBe('2025-03-05');
    expect(normalizeDate('2025')).toBeNull();
    expect(normalizeDate('31/02/2025')).toBeNull();
    expect(normalizeDate(null)).toBeNull();
  });

  it('campo duvidoso vira null e tipo desconhecido vira "other"', () => {
    const r = parse({
      readable: true,
      document: { kind: 'medalha', title: ' Curso de Python ', hours: '40', issuer: '' },
    });
    expect(r.data).toMatchObject({
      readable: true,
      document: { kind: 'other', title: 'Curso de Python', hours: 40, issuer: null },
      official: null,
    });
  });

  it('nota oficial só passa dentro da faixa do exame', () => {
    const doc = { kind: 'exam', title: 'TOEFL iBT' };
    const get = (score: unknown) => {
      const r = parse({ readable: true, document: doc, official: { kind: 'toefl', score } });
      return r.data?.readable ? r.data.official : undefined;
    };
    expect(get(104)).toEqual({ kind: 'TOEFL', score: 104, takenOn: null });
    expect(get(900)).toBeNull();
    expect(get(null)).toBeNull();
  });

  it('sem título legível a resposta é recusada; ilegível é aceito', () => {
    expect(parse({ readable: true, document: { kind: 'diploma' } }).success).toBe(false);
    expect(parse({ readable: false }).data).toEqual({ readable: false });
    expect(parse('texto solto').data).toEqual({ readable: false });
  });
});

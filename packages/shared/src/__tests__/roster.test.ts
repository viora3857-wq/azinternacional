import { describe, expect, it } from 'vitest';
import { parseCsv, rosterFromTable, subjectStats } from '../roster';

describe('planilha de alunos', () => {
  it('acha as colunas pelo título, em qualquer ordem, e ignora o resto', () => {
    const r = rosterFromTable([
      ['Colégio X', null],
      ['Nome', 'TURMA', 'E-mail', 'CPF'],
      ['Ana', '3A', ' Ana@Gmail.com ', '000'],
      ['Beto', 2, 'beto@x.com', '000'],
      ['Ruim', '1B', 'sem-arroba', '000'],
      [null, null, null, null],
    ]);
    expect(r.rows).toEqual([
      { email: 'ana@gmail.com', className: '3A' },
      { email: 'beto@x.com', className: '2' },
    ]);
    expect(r.invalid).toEqual(['sem-arroba']);
  });

  it('sem título usa a célula com @ e junta repetidos', () => {
    const r = rosterFromTable([['Ana', 'a@x.com'], ['a@x.com'], ['texto']]);
    expect(r.rows).toEqual([{ email: 'a@x.com', className: null }]);
  });

  it('lê CSV com ponto e vírgula, vírgula, aspas e BOM', () => {
    expect(parseCsv('\uFEFFE-mail;Turma\r\na@x.com;"3;A"\r\n')).toEqual([
      ['E-mail', 'Turma'],
      ['a@x.com', '3;A'],
    ]);
    expect(parseCsv('Email,Class\na@x.com,"B ""1"""')).toEqual([
      ['Email', 'Class'],
      ['a@x.com', 'B "1"'],
    ]);
  });
});

describe('matérias da turma', () => {
  it('cada aluno pesa igual, junta grafias e esconde grupo pequeno', () => {
    const r = subjectStats([
      { userId: '1', subject: 'Matemática', score: 10 },
      { userId: '1', subject: 'matematica', score: 8 },
      { userId: '2', subject: 'MATEMÁTICA', score: 5 },
      { userId: '3', subject: 'Matemática', score: 4 },
      { userId: '1', subject: 'Física', score: 2 },
      { userId: '2', subject: 'Física', score: 2 },
    ]);
    expect(r).toEqual({
      items: [{ subject: 'Matemática', average: 6, students: 3, weak: 2 }],
      hidden: 1,
    });
  });
});

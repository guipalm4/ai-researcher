import { describe, expect, it } from 'vitest';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { gradePrompt } from './grade.js';

const klabinDoc: RetrievedDoc = {
  ticker: 'KLBN',
  companyName: 'Klabin S.A.',
  setor: 'Papel e Celulose',
  period: '1T26',
  periodEnd: '2026-03-31',
  sourceUrl: 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2026.zip',
  fetchedAt: '2026-12-03T19:35:08.679Z',
  paragraph: 'No 1T26, a Klabin S.A. reportou prejuízo líquido de R$ 0,5 bilhão.',
  similarity: 0.87,
};

describe('gradePrompt', () => {
  it('manda as instruções como mensagem de sistema e a pergunta como mensagem do usuário', () => {
    const [system, human] = gradePrompt({ question: 'Qualquer', documents: [] });

    expect(system?.type).toBe('system');
    expect(human?.type).toBe('human');
  });

  it('inclui a pergunta e os documentos numerados com empresa e período', () => {
    const [, human] = gradePrompt({
      question: 'O que motivou o prejuízo da Klabin no 1T26?',
      documents: [klabinDoc],
    });

    expect(human?.content).toBe(
      'Pergunta: O que motivou o prejuízo da Klabin no 1T26?\n\n' +
        'Documentos:\n' +
        '[1] Klabin S.A. (KLBN), 1T26, encerrado em 2026-03-31\n' +
        'No 1T26, a Klabin S.A. reportou prejuízo líquido de R$ 0,5 bilhão.',
    );
  });

  it('não mostra a similaridade ao modelo', () => {
    const [, human] = gradePrompt({ question: 'Qualquer', documents: [klabinDoc] });

    expect(human?.content).not.toContain('0.87');
  });

  it('avisa quando não há documentos', () => {
    const [, human] = gradePrompt({ question: 'Qualquer', documents: [] });

    expect(human?.content).toContain('(nenhum documento encontrado)');
  });
});

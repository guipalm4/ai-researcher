import { describe, expect, it } from 'vitest';
import { arquivoDeDocumentosSchema, documentoCorpusSchema } from './documento-corpus.js';

// Recorte de um documento real (PETR, 1T26), como sai do corpus.
const documentoValido = {
  ticker: 'PETR',
  companyName: 'Petróleo Brasileiro S.A. - Petrobras',
  setor: 'Petróleo e Gás',
  period: '1T26',
  periodEnd: '2026-03-31',
  receitaLiquida: 123686000000,
  lucroBruto: 59602000000,
  lucroLiquido: 32761000000,
  ativoTotal: 1246068000000,
  patrimonioLiquido: 446372000000,
  caixaOperacional: 43975000000,
  sourceUrl: 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2026.zip',
  fetchedAt: '2026-12-03T19:35:08.679Z',
  receitaMesmoTrimestreAnoAnterior: 123144000000,
  paragraph:
    'No 1T26, a Petróleo Brasileiro S.A. - Petrobras reportou receita líquida de R$ 123,7 bilhões.',
};

describe('documentoCorpusSchema', () => {
  it('aceita um documento do corpus', () => {
    expect(documentoCorpusSchema.safeParse(documentoValido).success).toBe(true);
  });

  it('descarta o campo que não vai para o banco', () => {
    const documento = documentoCorpusSchema.parse(documentoValido);
    expect(documento).not.toHaveProperty('receitaMesmoTrimestreAnoAnterior');
  });

  it('aceita prejuízo (lucro negativo)', () => {
    const comPrejuizo = { ...documentoValido, lucroLiquido: -1500000000 };
    expect(documentoCorpusSchema.safeParse(comPrejuizo).success).toBe(true);
  });

  it('rejeita documento com parágrafo vazio', () => {
    const semParagrafo = { ...documentoValido, paragraph: '' };
    expect(documentoCorpusSchema.safeParse(semParagrafo).success).toBe(false);
  });

  it('rejeita indicador com casa decimal (os valores são reais inteiros)', () => {
    const comDecimal = { ...documentoValido, receitaLiquida: 123686.5 };
    expect(documentoCorpusSchema.safeParse(comDecimal).success).toBe(false);
  });

  it('rejeita período fora do formato NTAA', () => {
    const periodoErrado = { ...documentoValido, period: '2026-Q1' };
    expect(documentoCorpusSchema.safeParse(periodoErrado).success).toBe(false);
  });
});

describe('arquivoDeDocumentosSchema', () => {
  it('rejeita o arquivo inteiro se um dos trimestres for inválido', () => {
    const arquivo = [documentoValido, { ...documentoValido, period: 'X' }];
    expect(arquivoDeDocumentosSchema.safeParse(arquivo).success).toBe(false);
  });
});

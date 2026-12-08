import { z } from 'zod';

/**
 * Formato de um documento em `packages/corpus/data/documentos/{TICKER}.json`.
 *
 * O seed lê arquivos do disco, então esta é uma fronteira: o conteúdo é validado aqui
 * e, daqui para dentro, confiamos no tipo.
 *
 * Os campos são exatamente as colunas da tabela `documentos` (menos `id` e `embedding`).
 * O JSON também traz `receitaMesmoTrimestreAnoAnterior`, que só serve para montar o
 * parágrafo e não vai para o banco. Como o zod descarta campos que o schema não declara,
 * ele simplesmente não passa daqui.
 */
export const documentoCorpusSchema = z.object({
  ticker: z.string().min(1),
  companyName: z.string().min(1),
  setor: z.string().min(1),
  // Rótulo do trimestre: "1T26", "4T25".
  period: z.string().regex(/^[1-4]T\d{2}$/),
  periodEnd: z.iso.date(),

  // Valores em reais, inteiros. Lucro e caixa podem ser negativos.
  receitaLiquida: z.number().int(),
  lucroBruto: z.number().int(),
  lucroLiquido: z.number().int(),
  ativoTotal: z.number().int(),
  patrimonioLiquido: z.number().int(),
  caixaOperacional: z.number().int(),

  sourceUrl: z.url(),
  fetchedAt: z.iso.datetime(),
  paragraph: z.string().min(1),
});

/** Cada arquivo é a lista de trimestres de uma empresa. */
export const arquivoDeDocumentosSchema = z.array(documentoCorpusSchema);

export type DocumentoCorpus = z.infer<typeof documentoCorpusSchema>;

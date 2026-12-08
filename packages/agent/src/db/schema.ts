import {
  bigint,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

/**
 * Dimensão do vetor de embedding.
 *
 * O `gemini-embedding-001` gera 3072 dimensões por padrão, mas aceita reduzir a saída
 * (`outputDimensionality`). Usamos 768: o índice HNSW do pgvector só aceita até 2000
 * dimensões, e 768 é mais que suficiente para 80 parágrafos curtos.
 *
 * Quem gera os embeddings precisa pedir exatamente este tamanho. Mudar este número
 * invalida o índice inteiro — o seed precisa rodar de novo do zero.
 */
export const EMBEDDING_DIMENSIONS = 768;

/**
 * Um documento do corpus: uma empresa em um trimestre, já com o parágrafo pronto
 * e o vetor que o representa na busca semântica.
 *
 * Os nomes em TypeScript seguem o JSON do corpus (camelCase); no banco, as colunas
 * ficam em snake_case, o padrão do Postgres.
 */
export const documentos = pgTable(
  'documentos',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),

    ticker: text('ticker').notNull(),
    companyName: text('company_name').notNull(),
    setor: text('setor').notNull(),
    // Rótulo do trimestre, como "1T26".
    period: text('period').notNull(),
    // `mode: 'string'` mantém a data como "2026-03-31", igual ao JSON do corpus.
    periodEnd: date('period_end', { mode: 'string' }).notNull(),

    // Indicadores em reais (a conversão de milhares já aconteceu no corpus).
    // Passam de 2^31, então precisam de bigint. Ficam bem abaixo de 2^53, então
    // `mode: 'number'` é seguro e devolve um number comum em vez de um BigInt.
    receitaLiquida: bigint('receita_liquida', { mode: 'number' }).notNull(),
    lucroBruto: bigint('lucro_bruto', { mode: 'number' }).notNull(),
    lucroLiquido: bigint('lucro_liquido', { mode: 'number' }).notNull(),
    ativoTotal: bigint('ativo_total', { mode: 'number' }).notNull(),
    patrimonioLiquido: bigint('patrimonio_liquido', { mode: 'number' }).notNull(),
    caixaOperacional: bigint('caixa_operacional', { mode: 'number' }).notNull(),

    sourceUrl: text('source_url').notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'string' }).notNull(),

    // O texto que vira embedding e que o agente cita na resposta.
    paragraph: text('paragraph').notNull(),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
  },
  (table) => [
    // Uma empresa tem um único documento por trimestre. É também a chave que o seed
    // usa para não duplicar linhas ao rodar de novo.
    uniqueIndex('documentos_ticker_period_idx').on(table.ticker, table.period),

    // HNSW com distância de cosseno: é o índice que a busca por similaridade usa.
    // A consulta precisa usar o mesmo operador (`<=>`), senão o índice é ignorado.
    index('documentos_embedding_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
  ],
);

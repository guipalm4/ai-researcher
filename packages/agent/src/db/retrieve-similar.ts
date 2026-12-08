import { cosineDistance, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { documentos } from './schema.js';

/** Quantos documentos a busca devolve quando ninguém diz outro número. */
export const DEFAULT_TOP_K = 5;

/**
 * Um documento devolvido pela busca semântica: os metadados que a resposta precisa citar
 * (empresa, período, fonte e data da coleta), o parágrafo e o quanto ele se parece com a
 * pergunta.
 *
 * O vetor `embedding` fica de fora de propósito. Ele tem 768 números e nenhum nó
 * depois do `retrieve` precisa dele.
 */
export interface RetrievedDoc {
  ticker: string;
  companyName: string;
  setor: string;
  period: string;
  periodEnd: string;
  sourceUrl: string;
  fetchedAt: string;
  paragraph: string;
  /** Similaridade de cosseno com a pergunta: 1 é idêntico. Quanto maior, mais parecido. */
  similarity: number;
}

/**
 * Busca no Postgres os `topK` documentos mais próximos de um embedding.
 *
 * `cosineDistance` vira o operador `<=>` do pgvector, que devolve a distância: 0 é
 * idêntico, quanto menor, mais parecido. Duas escolhas aqui andam juntas:
 *
 * - O ORDER BY usa a distância crua, em ordem crescente. É a única forma que o índice HNSW
 *   (criado com `vector_cosine_ops`) sabe responder. Ordenar por `1 - distância` em ordem
 *   decrescente dá o mesmo resultado, mas o Postgres não percebe isso e lê a tabela inteira.
 * - O SELECT devolve a similaridade, `1 - distância`, que é mais fácil de ler. Calcular no
 *   SELECT não atrapalha o índice: o que decide o uso do índice é o ORDER BY.
 */
export async function retrieveSimilar(
  db: NodePgDatabase,
  embedding: number[],
  topK: number = DEFAULT_TOP_K,
): Promise<RetrievedDoc[]> {
  const distance = cosineDistance(documentos.embedding, embedding);

  return db
    .select({
      ticker: documentos.ticker,
      companyName: documentos.companyName,
      setor: documentos.setor,
      period: documentos.period,
      periodEnd: documentos.periodEnd,
      sourceUrl: documentos.sourceUrl,
      fetchedAt: documentos.fetchedAt,
      paragraph: documentos.paragraph,
      similarity: sql<number>`1 - (${distance})`,
    })
    .from(documentos)
    .orderBy(distance)
    .limit(topK);
}

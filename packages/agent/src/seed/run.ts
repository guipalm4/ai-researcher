import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Embeddings } from '@langchain/core/embeddings';
import { chunkArray } from '@langchain/core/utils/chunk_array';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { z } from 'zod';
import { documentos, EMBEDDING_DIMENSIONS } from '../db/schema.js';
import { variavelObrigatoria } from '../env.js';
import { criarEmbeddingsVertex } from '../providers/embeddings.js';
import { arquivoDeDocumentosSchema, type DocumentoCorpus } from './documento-corpus.js';

/**
 * Seed: lê os JSONs versionados do corpus, gera o embedding de cada parágrafo e grava
 * tudo no Postgres. Não acessa a CVM — só a Vertex AI (embeddings) e o banco.
 *
 * Pode rodar quantas vezes quiser: o insert é um upsert por (ticker, period), então rodar
 * de novo atualiza as linhas em vez de duplicar. Se cair no meio, é só rodar outra vez.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Funciona tanto de `src/seed/` (tsx) quanto de `dist/seed/` (build): os dois sobem três níveis até `packages/`.
const DOCUMENTOS_DIR = path.join(HERE, '../../../corpus/data/documentos');

/**
 * Quantos parágrafos vão para o modelo de embedding de cada vez.
 *
 * Atenção ao que "lote" significa aqui: o `VertexAIEmbeddings` faz uma requisição por
 * texto, todas em paralelo. Então um lote de 10 são até 10 requisições simultâneas à
 * Vertex AI — e não uma requisição com 10 textos. O lote limita a concorrência.
 */
const TAMANHO_DO_LOTE = 10;

function lerDocumentos(): DocumentoCorpus[] {
  const arquivos = readdirSync(DOCUMENTOS_DIR)
    .filter((arquivo) => arquivo.endsWith('.json'))
    .sort();

  return arquivos.flatMap((arquivo) => {
    const conteudo: unknown = JSON.parse(readFileSync(path.join(DOCUMENTOS_DIR, arquivo), 'utf-8'));
    const resultado = arquivoDeDocumentosSchema.safeParse(conteudo);
    if (!resultado.success) {
      throw new Error(`${arquivo} não passou na validação:\n${z.prettifyError(resultado.error)}`);
    }
    return resultado.data;
  });
}

async function gerarEmbeddings(
  embeddings: Embeddings,
  lote: DocumentoCorpus[],
): Promise<number[][]> {
  const vetores = await embeddings.embedDocuments(lote.map((documento) => documento.paragraph));

  // O vetor i corresponde ao documento i. Se a contagem não bater, cada vetor iria parar
  // no documento errado sem nenhum erro — então é melhor parar aqui.
  if (vetores.length !== lote.length) {
    throw new Error(`Pedi ${lote.length} embeddings e recebi ${vetores.length}.`);
  }
  for (const vetor of vetores) {
    if (vetor.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Embedding com ${vetor.length} dimensões; a coluna espera ${EMBEDDING_DIMENSIONS}.`,
      );
    }
  }
  return vetores;
}

async function salvar(
  db: NodePgDatabase,
  lote: DocumentoCorpus[],
  vetores: number[][],
): Promise<void> {
  for (const [i, documento] of lote.entries()) {
    const linha = { ...documento, embedding: vetores[i] };

    // Upsert: se já existe uma linha com o mesmo (ticker, period) — o índice único do
    // schema —, o Postgres atualiza essa linha com os valores novos em vez de inserir outra.
    await db
      .insert(documentos)
      .values(linha)
      .onConflictDoUpdate({ target: [documentos.ticker, documentos.period], set: linha });
  }
}

async function main(): Promise<void> {
  // Primeiro o que não depende de rede: se um JSON estiver quebrado, para antes de gastar
  // qualquer chamada à Vertex AI.
  const todos = lerDocumentos();
  console.log(`${todos.length} documentos lidos e validados.`);

  const embeddings = criarEmbeddingsVertex();
  const pool = new Pool({ connectionString: variavelObrigatoria('DATABASE_URL') });
  const db = drizzle({ client: pool });

  try {
    const lotes = chunkArray(todos, TAMANHO_DO_LOTE);
    for (const [i, lote] of lotes.entries()) {
      const vetores = await gerarEmbeddings(embeddings, lote);
      await salvar(db, lote, vetores);
      console.log(`Lote ${i + 1}/${lotes.length}: ${lote.length} documentos gravados.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

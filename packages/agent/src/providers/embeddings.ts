import type { Embeddings } from '@langchain/core/embeddings';
import { VertexAIEmbeddings } from '@langchain/google-vertexai';
import { EMBEDDING_DIMENSIONS } from '../db/schema.js';
import { variavelObrigatoria } from '../env.js';

/**
 * Cria o cliente que gera embeddings de verdade, chamando a Vertex AI.
 *
 * O tipo de retorno é o `Embeddings` genérico do LangChain, e não `VertexAIEmbeddings`.
 * Quem usa este cliente (o seed agora, o nó `retrieve` depois) só conhece `embedDocuments`
 * e `embedQuery`. É isso que permite ao modo DEMO trocar esta função por um fake que não
 * acessa a rede, sem mexer em quem consome.
 *
 * Autenticação: Application Default Credentials. Localmente, vem do
 * `gcloud auth application-default login`; no Cloud Run, da service account do serviço.
 * Nenhuma chave fica em arquivo.
 *
 * Duas limitações desta biblioteca, conferidas no código do `@langchain/google-common`:
 * - `embedDocuments` faz uma requisição por texto, todas em paralelo — não junta os textos
 *   numa requisição só.
 * - Não há como enviar `taskType` (RETRIEVAL_DOCUMENT / RETRIEVAL_QUERY). Documentos e
 *   perguntas são embedados do mesmo jeito, o que funciona desde que os dois lados usem
 *   este mesmo cliente.
 */
export function criarEmbeddingsVertex(): Embeddings {
  return new VertexAIEmbeddings({
    model: variavelObrigatoria('MODEL_EMBEDDING'),
    // O gemini-embedding-001 gera 3072 dimensões por padrão. Pedimos 768, o tamanho
    // da coluna `embedding` — ver o comentário de EMBEDDING_DIMENSIONS no schema.
    dimensions: EMBEDDING_DIMENSIONS,
    location: variavelObrigatoria('GOOGLE_CLOUD_LOCATION'),
    // A Vertex AI só aceita ADC (OAuth2), nunca API key. Mas, se existir GOOGLE_API_KEY no
    // ambiente — comum em quem já usou o Gemini pelo AI Studio —, a biblioteca usa essa chave
    // mesmo para a Vertex, e a chamada falha com 401. Passar string vazia desliga esse atalho:
    // vazio não é `undefined`, então a variável não é lida, e a biblioteca cai no ADC.
    apiKey: '',
    // GOOGLE_CLOUD_PROJECT_ID, e não GOOGLE_CLOUD_PROJECT: esta última é lida sozinha por
    // várias ferramentas do Google e pode já estar apontando para outro projeto na sua máquina.
    authOptions: { projectId: variavelObrigatoria('GOOGLE_CLOUD_PROJECT_ID') },
  });
}

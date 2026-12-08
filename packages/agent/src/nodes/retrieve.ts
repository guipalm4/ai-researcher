import type { Embeddings } from '@langchain/core/embeddings';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import type { ResearchState } from '../state.js';

/**
 * A busca de que o nó precisa: recebe o embedding da pergunta e devolve os documentos
 * mais próximos. Em produção é o `retrieveSimilar` com o banco já ligado, que busca 5
 * documentos por padrão; no teste, uma função que devolve uma lista fixa.
 */
export type SearchSimilar = (embedding: number[]) => Promise<RetrievedDoc[]>;

export interface RetrieveNodeDeps {
  embeddings: Embeddings;
  searchSimilar: SearchSimilar;
}

/**
 * Cria o nó `retrieve`: transforma a pergunta em embedding e busca os documentos mais
 * próximos no corpus.
 *
 * É uma factory, e não uma função solta, porque o nó chama a rede (Vertex AI) e o banco.
 * As duas dependências chegam por parâmetro: o teste passa fakes, e nenhum teste acessa
 * a rede ou o Postgres.
 *
 * O nó lê só `question` do estado e devolve só `documents`. O LangGraph junta essa
 * atualização ao estado; o resto dos campos não é assunto deste nó.
 */
export function makeRetrieveNode({ embeddings, searchSimilar }: RetrieveNodeDeps) {
  return async (state: typeof ResearchState.State): Promise<typeof ResearchState.Update> => {
    // `embedQuery`, e não `embedDocuments`: é um texto só. O cliente precisa ser o mesmo
    // que o seed usou para os documentos, senão os vetores não são comparáveis.
    const questionEmbedding = await embeddings.embedQuery(state.question);

    const documents = await searchSimilar(questionEmbedding);

    return { documents };
  };
}

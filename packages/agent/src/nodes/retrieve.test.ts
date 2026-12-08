import { Embeddings } from '@langchain/core/embeddings';
import { END, START, StateGraph } from '@langchain/langgraph';
import { describe, expect, it, vi } from 'vitest';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { ResearchState } from '../state.js';
import { makeRetrieveNode } from './retrieve.js';

/** Embeddings fake: devolve sempre o mesmo vetor e guarda os textos que recebeu. */
class FakeEmbeddings extends Embeddings {
  readonly receivedTexts: string[] = [];

  constructor(private readonly vector: number[]) {
    super({});
  }

  embedQuery(text: string): Promise<number[]> {
    this.receivedTexts.push(text);
    return Promise.resolve(this.vector);
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map((text) => this.embedQuery(text)));
  }
}

const petrDoc: RetrievedDoc = {
  ticker: 'PETR',
  companyName: 'Petróleo Brasileiro S.A. - Petrobras',
  setor: 'Petróleo e Gás',
  period: '1T26',
  periodEnd: '2026-03-31',
  sourceUrl: 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2026.zip',
  fetchedAt: '2026-12-03T19:35:08.679Z',
  paragraph:
    'No 1T26, a Petróleo Brasileiro S.A. - Petrobras reportou receita líquida de R$ 123,7 bilhões.',
  similarity: 0.88,
};

/** Estado vazio do grafo; cada teste troca só a pergunta. */
function stateWith(question: string): typeof ResearchState.State {
  return { question, documents: [], sufficient: false, missingAspects: [], iterations: 0 };
}

describe('makeRetrieveNode', () => {
  it('gera o embedding da pergunta e busca com ele', async () => {
    const embeddings = new FakeEmbeddings([0.1, 0.2, 0.3]);
    const searchSimilar = vi.fn().mockResolvedValue([petrDoc]);
    const retrieve = makeRetrieveNode({ embeddings, searchSimilar });

    await retrieve(stateWith('Qual a receita da Petrobras no 1T26?'));

    expect(embeddings.receivedTexts).toEqual(['Qual a receita da Petrobras no 1T26?']);
    expect(searchSimilar).toHaveBeenCalledWith([0.1, 0.2, 0.3]);
  });

  it('devolve os documentos da busca em `documents`', async () => {
    const retrieve = makeRetrieveNode({
      embeddings: new FakeEmbeddings([0.1]),
      searchSimilar: () => Promise.resolve([petrDoc]),
    });

    const result = await retrieve(stateWith('Receita da Petrobras?'));

    expect(result).toEqual({ documents: [petrDoc] });
  });

  it('devolve lista vazia quando a busca não encontra nada', async () => {
    const retrieve = makeRetrieveNode({
      embeddings: new FakeEmbeddings([0.1]),
      searchSimilar: () => Promise.resolve([]),
    });

    const result = await retrieve(stateWith('Receita da Petrobras?'));

    expect(result.documents).toEqual([]);
  });

  it('roda dentro de um StateGraph e preenche `documents` no estado', async () => {
    const retrieve = makeRetrieveNode({
      embeddings: new FakeEmbeddings([0.1]),
      searchSimilar: () => Promise.resolve([petrDoc]),
    });
    const graph = new StateGraph(ResearchState)
      .addNode('retrieve', retrieve)
      .addEdge(START, 'retrieve')
      .addEdge('retrieve', END)
      .compile();

    // O grafo recebe só a pergunta: `documents` começa vazio pelo default do estado.
    const finalState = await graph.invoke({ question: 'Receita da Petrobras?' });

    expect(finalState.question).toBe('Receita da Petrobras?');
    expect(finalState.documents).toEqual([petrDoc]);
  });
});

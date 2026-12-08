import { fakeModel } from '@langchain/core/testing';
import { END, START, StateGraph } from '@langchain/langgraph';
import { describe, expect, it } from 'vitest';
import type { RetrievedDoc } from '../db/retrieve-similar.js';
import { ResearchState } from '../state.js';
import { makeGradeNode } from './grade.js';

const valeDoc: RetrievedDoc = {
  ticker: 'VALE',
  companyName: 'Vale S.A.',
  setor: 'Mineração',
  period: '3T25',
  periodEnd: '2025-09-30',
  sourceUrl: 'https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/ITR/DADOS/itr_cia_aberta_2025.zip',
  fetchedAt: '2026-12-03T19:35:08.679Z',
  paragraph: 'No 3T25, a Vale S.A. reportou receita líquida de R$ 56,7 bilhões.',
  similarity: 0.91,
};

const initialState = {
  question: 'Qual foi a receita líquida da Vale no 3T25?',
  documents: [valeDoc],
  sufficient: false,
  missingAspects: [],
  iterations: 0,
};

describe('makeGradeNode', () => {
  it('devolve suficiente quando o modelo classifica o contexto como suficiente', async () => {
    const llm = fakeModel().structuredResponse({ sufficient: true, missingAspects: [] });
    const grade = makeGradeNode(llm);

    const result = await grade(initialState);

    expect(result).toEqual({ sufficient: true, missingAspects: [], iterations: 1 });
  });

  it('repassa o que falta quando o modelo classifica como insuficiente', async () => {
    const llm = fakeModel().structuredResponse({
      sufficient: false,
      missingAspects: ['motivo da queda da receita da Vale no 1T26'],
    });
    const grade = makeGradeNode(llm);

    const result = await grade({
      ...initialState,
      question: 'Por que a receita da Vale caiu do 4T25 para o 1T26?',
    });

    expect(result).toEqual({
      sufficient: false,
      missingAspects: ['motivo da queda da receita da Vale no 1T26'],
      iterations: 1,
    });
  });

  it('roda dentro de um StateGraph e soma uma iteração no estado', async () => {
    const llm = fakeModel().structuredResponse({ sufficient: true, missingAspects: [] });
    const graph = new StateGraph(ResearchState)
      .addNode('grade', makeGradeNode(llm))
      .addEdge(START, 'grade')
      .addEdge('grade', END)
      .compile();

    const finalState = await graph.invoke({
      question: 'Qual foi a receita líquida da Vale no 3T25?',
      documents: [valeDoc],
    });

    expect(finalState.sufficient).toBe(true);
    expect(finalState.missingAspects).toEqual([]);
    expect(finalState.iterations).toBe(1);
  });
});

import { ReducedValue, StateSchema } from '@langchain/langgraph';
import { z } from 'zod';
import type { RetrievedDoc } from './db/retrieve-similar.js';

/**
 * O estado do grafo: o contrato entre os nós.
 *
 * Cada nó lê o que precisa daqui e devolve só os campos que mudou. Um campo só entra
 * neste estado quando mais de um nó o usa — estado não é gaveta.
 *
 * Campos sem reducer funcionam como "o último valor vence": quando um nó devolve
 * `documents`, a lista nova substitui a anterior.
 */
export const ResearchState = new StateSchema({
  question: z.string(),
  // `z.custom` só informa o tipo: quem garante o formato do documento é a consulta
  // em `retrieveSimilar`, que é tipada pelo schema do banco.
  documents: z.array(z.custom<RetrievedDoc>()).default(() => []),

  // Escritos pelo `grade`. A aresta condicional lê `sufficient` para escolher entre
  // `answer` e `webSearch`; o `webSearch` usa `missingAspects` para montar a busca.
  sufficient: z.boolean().default(false),
  missingAspects: z.array(z.string()).default(() => []),

  // Quantas vezes o `grade` já avaliou o contexto. Cada execução devolve `1`, e o
  // reducer soma — é o que a aresta usa para não deixar o grafo em laço.
  iterations: new ReducedValue(z.number().default(0), {
    reducer: (prev, next) => prev + next,
  }),
});

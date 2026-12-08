import { StateSchema } from '@langchain/langgraph';
import { z } from 'zod';
import type { RetrievedDoc } from './db/retrieve-similar.js';

/**
 * O estado do grafo: o contrato entre os nós.
 *
 * Cada nó lê o que precisa daqui e devolve só os campos que mudou. Um campo só entra
 * neste estado quando mais de um nó o usa — estado não é gaveta. Por isso, por enquanto,
 * ele tem só a pergunta e os documentos; `grade` acrescenta os campos dele quando nascer.
 *
 * Campos sem reducer funcionam como "o último valor vence": quando um nó devolve
 * `documents`, a lista nova substitui a anterior.
 */
export const ResearchState = new StateSchema({
  question: z.string(),
  // `z.custom` só informa o tipo: quem garante o formato do documento é a consulta
  // em `retrieveSimilar`, que é tipada pelo schema do banco.
  documents: z.array(z.custom<RetrievedDoc>()).default(() => []),
});

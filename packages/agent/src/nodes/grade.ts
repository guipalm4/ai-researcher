import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { z } from 'zod';
import { gradePrompt } from '../prompts/grade.js';
import type { ResearchState } from '../state.js';

/**
 * O formato que o modelo é obrigado a devolver. As descrições vão junto para o modelo:
 * são parte da instrução, não só documentação.
 *
 * A decisão de rota nasce deste boolean, validado pelo zod — nunca de procurar "sim"
 * ou "não" num texto livre.
 */
const gradeResult = z.object({
  sufficient: z
    .boolean()
    .describe('true se os documentos trazem os números de que a pergunta precisa'),
  missingAspects: z
    .array(z.string())
    .describe(
      'o que falta para responder, em frases curtas para busca na web; vazio se suficiente',
    ),
});

/**
 * Cria o nó `grade`: pergunta ao modelo se os documentos recuperados bastam para
 * responder à pergunta.
 *
 * O modelo chega por parâmetro, já configurado (em produção, com o `MODEL_GRADE`). O
 * teste passa um modelo fake, e nenhum teste chama a Vertex AI.
 *
 * O nó não decide para onde o grafo vai: ele só escreve `sufficient` e `missingAspects`
 * no estado. Quem escolhe entre `answer` e `webSearch` é a aresta condicional.
 */
export function makeGradeNode(llm: BaseChatModel) {
  // `withStructuredOutput` devolve um modelo que responde já no formato do schema.
  const structuredLlm = llm.withStructuredOutput(gradeResult, { name: 'grade' });

  return async (state: typeof ResearchState.State): Promise<typeof ResearchState.Update> => {
    const result = await structuredLlm.invoke(
      gradePrompt({ question: state.question, documents: state.documents }),
    );

    return {
      sufficient: result.sufficient,
      missingAspects: result.missingAspects,
      // Cada avaliação conta uma iteração; o reducer do estado soma.
      iterations: 1,
    };
  };
}

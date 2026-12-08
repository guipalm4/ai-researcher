import { HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import type { RetrievedDoc } from '../db/retrieve-similar.js';

/**
 * Instruções fixas do `grade`. O ponto central é a regra das perguntas qualitativas: o
 * corpus só tem números, então "por que", notícia, guidance e previsão nunca estão nele —
 * nem quando o documento recuperado é da empresa certa. Sem essa regra, o modelo tende a
 * ver o documento certo e responder "suficiente".
 */
const SYSTEM_PROMPT = `Você avalia se um contexto basta para responder a uma pergunta sobre empresas listadas na B3. Você não responde à pergunta: só classifica o contexto.

O contexto vem de uma base que contém apenas números: indicadores financeiros trimestrais (receita líquida, lucro bruto, lucro líquido, ativo total, patrimônio líquido e caixa operacional) de uma empresa em um trimestre, extraídos dos formulários ITR e DFP da CVM.

Classifique como suficiente (sufficient: true) quando os documentos trazem os números de que a pergunta precisa, da empresa e do período que ela pede. Contas feitas a partir desses números também contam: margem, variação entre trimestres, comparação entre empresas.

Classifique como insuficiente (sufficient: false) quando:
- falta a empresa ou o período que a pergunta pede;
- falta o indicador que a pergunta pede;
- a pergunta é qualitativa. Isso vale sempre, mesmo que exista documento da empresa certa, porque números não explicam a si mesmos. São qualitativas as perguntas sobre: o motivo por trás de um número (por que subiu, por que caiu, o que causou), notícias, fatos relevantes, guidance e projeções da empresa, previsão de preço de ação, reação do mercado, estratégia e posição competitiva.

Se a pergunta mistura as duas coisas — pede um número e também o motivo dele —, classifique como insuficiente: a parte qualitativa não está no contexto.

Em missingAspects, liste o que falta, em frases curtas que sirvam de consulta para uma busca na web, como "motivo do prejuízo da Klabin no 1T26". Se o contexto é suficiente, devolva uma lista vazia.`;

/**
 * Formata os documentos como uma lista numerada: empresa, período e o parágrafo.
 * A similaridade fica de fora — o modelo deve julgar pelo conteúdo, não pela nota da busca.
 */
function formatDocuments(documents: RetrievedDoc[]): string {
  if (documents.length === 0) {
    return '(nenhum documento encontrado)';
  }

  return documents
    .map(
      (doc, i) =>
        `[${i + 1}] ${doc.companyName} (${doc.ticker}), ${doc.period}, encerrado em ${doc.periodEnd}\n${doc.paragraph}`,
    )
    .join('\n\n');
}

export function gradePrompt({
  question,
  documents,
}: {
  question: string;
  documents: RetrievedDoc[];
}): BaseMessage[] {
  return [
    new SystemMessage(SYSTEM_PROMPT),
    new HumanMessage(`Pergunta: ${question}\n\nDocumentos:\n${formatDocuments(documents)}`),
  ];
}

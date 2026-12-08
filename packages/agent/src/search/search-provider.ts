/**
 * Um resultado de busca na web, já no formato que o resto do agente entende.
 *
 * Cada provedor devolve muito mais coisa (posição, sitelinks, data, imagens). Aqui ficam só
 * os três campos que o nó `webSearch` vai usar: o título e o trecho viram contexto para o
 * modelo, e a URL vira a citação da resposta.
 */
export interface SearchResult {
  title: string;
  snippet: string;
  url: string;
}

/**
 * O contrato que todo provedor de busca cumpre: recebe a pergunta, devolve resultados.
 *
 * Quem usa a busca só conhece esta interface. Trocar Serper por Google Custom Search (ou por
 * um fake nos testes) é escolher outra implementação na fábrica `criarSearchProvider`, sem
 * mexer em quem consome.
 */
export interface SearchProvider {
  search(query: string): Promise<SearchResult[]>;
}

/**
 * O provedor respondeu com status HTTP de erro (chave inválida, cota estourada, fora do ar).
 *
 * É uma classe própria, e não um `Error` genérico, para que quem chama consiga distinguir
 * uma falha da busca de um bug no código — e decidir se tenta de novo.
 *
 * A mensagem nunca inclui a URL da requisição: no Google Custom Search a chave vai na query
 * string, e a mensagem de erro costuma parar em log.
 */
export class SearchRequestError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
  ) {
    super(`A busca no ${provider} falhou com status HTTP ${status}.`);
    this.name = 'SearchRequestError';
  }
}

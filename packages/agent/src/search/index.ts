import { variavelObrigatoria } from '../env.js';
import { makeGoogleCustomSearchProvider } from './google-custom-search.js';
import type { SearchProvider } from './search-provider.js';
import { makeSerperProvider } from './serper.js';

export { makeGoogleCustomSearchProvider } from './google-custom-search.js';
export { SearchRequestError, type SearchProvider, type SearchResult } from './search-provider.js';
export { makeSerperProvider } from './serper.js';

/**
 * Escolhe o provedor de busca pela variável SEARCH_PROVIDER (`serper` quando ausente) e o
 * monta com as chaves lidas do ambiente.
 *
 * As chaves são conferidas aqui, na criação, e não na primeira busca: se faltar alguma, a
 * aplicação falha ao subir, com o nome da variável na mensagem, em vez de falhar no meio de
 * uma pergunta.
 *
 * A chave do Google Custom Search se chama GOOGLE_CUSTOM_SEARCH_API_KEY, e não
 * GOOGLE_API_KEY, de propósito: a biblioteca da Vertex AI lê GOOGLE_API_KEY sozinha e passa
 * a rejeitar o ADC (ver o comentário em `providers/embeddings.ts`).
 */
export function criarSearchProvider(): SearchProvider {
  const provider = process.env.SEARCH_PROVIDER || 'serper';

  switch (provider) {
    case 'serper':
      return makeSerperProvider(variavelObrigatoria('SERPER_API_KEY'));

    case 'google-custom-search':
      return makeGoogleCustomSearchProvider(
        variavelObrigatoria('GOOGLE_CUSTOM_SEARCH_API_KEY'),
        variavelObrigatoria('GOOGLE_CUSTOM_SEARCH_CX'),
      );

    default:
      throw new Error(
        `SEARCH_PROVIDER="${provider}" não é um provedor de busca conhecido. ` +
          'Use "serper" ou "google-custom-search".',
      );
  }
}

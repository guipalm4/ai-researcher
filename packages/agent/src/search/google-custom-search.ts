import { z } from 'zod';
import { SearchRequestError, type SearchProvider, type SearchResult } from './search-provider.js';

const GOOGLE_CUSTOM_SEARCH_URL = 'https://www.googleapis.com/customsearch/v1';

/**
 * O pedaço da resposta do Google Custom Search que nos interessa.
 *
 * Mesma ideia do Serper: a resposta externa é validada aqui. A diferença de formato entre os
 * dois provedores — `items` aqui, `organic` lá — morre dentro de cada arquivo.
 *
 * - Quando a busca não acha nada, o Google simplesmente omite `items`: vira lista vazia.
 * - `snippet` pode faltar num resultado: vira texto vazio.
 */
const googleResponseSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string(),
        link: z.string(),
        snippet: z.string().default(''),
      }),
    )
    .default([]),
});

/**
 * Busca na web pelo Google Custom Search JSON API.
 *
 * É só um `fetch`, sem SDK: GET com a chave (`key`), o id do mecanismo de busca (`cx`) e a
 * pergunta (`q`) na query string. O `URLSearchParams` cuida de codificar acentos e espaços.
 */
export function makeGoogleCustomSearchProvider(apiKey: string, cx: string): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const params = new URLSearchParams({ key: apiKey, cx, q: query });
      const response = await fetch(`${GOOGLE_CUSTOM_SEARCH_URL}?${params}`);

      if (!response.ok) {
        throw new SearchRequestError('Google Custom Search', response.status);
      }

      const body = googleResponseSchema.parse(await response.json());

      return body.items.map((item) => ({
        title: item.title,
        snippet: item.snippet,
        url: item.link,
      }));
    },
  };
}

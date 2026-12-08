import { z } from 'zod';
import { SearchRequestError, type SearchProvider, type SearchResult } from './search-provider.js';

const SERPER_URL = 'https://google.serper.dev/search';

/**
 * O pedaço da resposta do Serper que nos interessa.
 *
 * A resposta de um serviço externo é uma fronteira, como um arquivo lido do disco: validamos
 * aqui e, daqui para dentro, confiamos no tipo. O zod descarta os campos que não declaramos
 * (`position`, `sitelinks`, `knowledgeGraph`...).
 *
 * - `organic` pode faltar quando a busca não acha nada: vira lista vazia.
 * - `snippet` às vezes não vem num resultado: vira texto vazio, e o resultado continua valendo
 *   pelo título e pela URL.
 */
const serperResponseSchema = z.object({
  organic: z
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
 * Busca na web pelo Serper (https://serper.dev), uma API que devolve os resultados do Google.
 *
 * É só um `fetch`, sem SDK: POST com a pergunta no corpo e a chave no header `X-API-KEY`.
 */
export function makeSerperProvider(apiKey: string): SearchProvider {
  return {
    async search(query: string): Promise<SearchResult[]> {
      const response = await fetch(SERPER_URL, {
        method: 'POST',
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ q: query }),
      });

      if (!response.ok) {
        throw new SearchRequestError('Serper', response.status);
      }

      const body = serperResponseSchema.parse(await response.json());

      return body.organic.map((item) => ({
        title: item.title,
        snippet: item.snippet,
        url: item.link,
      }));
    },
  };
}

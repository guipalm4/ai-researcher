import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeGoogleCustomSearchProvider } from './google-custom-search.js';
import { SearchRequestError } from './search-provider.js';

/** Troca o `fetch` global por um fake que sempre devolve esta resposta. Nada vai à rede. */
function stubFetch(body: unknown, status = 200) {
  const fetchFake = vi.fn<(url: string) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fetchFake);
  return fetchFake;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('makeGoogleCustomSearchProvider', () => {
  it('envia GET com key, cx e q na query string', async () => {
    const fetchFake = stubFetch({});

    await makeGoogleCustomSearchProvider('chave-de-teste', 'id-do-cx').search('lucro do Itaú');

    const url = new URL(fetchFake.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/customsearch/v1');
    expect(url.searchParams.get('key')).toBe('chave-de-teste');
    expect(url.searchParams.get('cx')).toBe('id-do-cx');
    expect(url.searchParams.get('q')).toBe('lucro do Itaú');
  });

  it('converte items[] em SearchResult[], trocando link por url', async () => {
    stubFetch({
      kind: 'customsearch#search',
      items: [
        {
          kind: 'customsearch#result',
          title: 'Itaú tem lucro recorde',
          link: 'https://exemplo.com/itau',
          snippet: 'O banco reportou lucro de...',
          displayLink: 'exemplo.com',
        },
      ],
    });

    const results = await makeGoogleCustomSearchProvider('chave', 'cx').search('lucro do Itaú');

    expect(results).toEqual([
      {
        title: 'Itaú tem lucro recorde',
        snippet: 'O banco reportou lucro de...',
        url: 'https://exemplo.com/itau',
      },
    ]);
  });

  it('devolve lista vazia quando a busca não acha nada e items não vem', async () => {
    stubFetch({ kind: 'customsearch#search', searchInformation: { totalResults: '0' } });

    const results = await makeGoogleCustomSearchProvider('chave', 'cx').search('nada');

    expect(results).toEqual([]);
  });

  it('lança SearchRequestError sem expor a chave quando o Google responde erro', async () => {
    stubFetch({ error: { code: 403, message: 'Forbidden' } }, 403);

    const search = makeGoogleCustomSearchProvider('chave-secreta', 'cx').search('Itaú');

    await expect(search).rejects.toBeInstanceOf(SearchRequestError);
    await expect(search).rejects.toMatchObject({ provider: 'Google Custom Search', status: 403 });
    await expect(search).rejects.not.toThrow(/chave-secreta/);
  });
});

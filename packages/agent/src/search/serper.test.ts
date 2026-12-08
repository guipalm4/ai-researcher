import { afterEach, describe, expect, it, vi } from 'vitest';
import { SearchRequestError } from './search-provider.js';
import { makeSerperProvider } from './serper.js';

/** Troca o `fetch` global por um fake que sempre devolve esta resposta. Nada vai à rede. */
function stubFetch(body: unknown, status = 200) {
  const fetchFake = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchFake);
  return fetchFake;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('makeSerperProvider', () => {
  it('envia POST com a chave no header X-API-KEY e a pergunta no corpo', async () => {
    const fetchFake = stubFetch({ organic: [] });

    await makeSerperProvider('chave-de-teste').search('margem da Vale');

    expect(fetchFake).toHaveBeenCalledWith('https://google.serper.dev/search', {
      method: 'POST',
      headers: { 'X-API-KEY': 'chave-de-teste', 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: 'margem da Vale' }),
    });
  });

  it('converte organic[] em SearchResult[], trocando link por url', async () => {
    stubFetch({
      searchParameters: { q: 'margem da Vale' },
      organic: [
        {
          title: 'Vale divulga resultados do 3T25',
          link: 'https://exemplo.com/vale-3t25',
          snippet: 'A margem EBITDA da Vale caiu no trimestre...',
          position: 1,
        },
      ],
    });

    const results = await makeSerperProvider('chave').search('margem da Vale');

    expect(results).toEqual([
      {
        title: 'Vale divulga resultados do 3T25',
        snippet: 'A margem EBITDA da Vale caiu no trimestre...',
        url: 'https://exemplo.com/vale-3t25',
      },
    ]);
  });

  it('usa texto vazio quando um resultado vem sem snippet', async () => {
    stubFetch({ organic: [{ title: 'Vale', link: 'https://exemplo.com/vale' }] });

    const results = await makeSerperProvider('chave').search('Vale');

    expect(results).toEqual([{ title: 'Vale', snippet: '', url: 'https://exemplo.com/vale' }]);
  });

  it('devolve lista vazia quando a resposta não traz organic', async () => {
    stubFetch({ searchParameters: { q: 'nada' } });

    const results = await makeSerperProvider('chave').search('nada');

    expect(results).toEqual([]);
  });

  it('lança SearchRequestError com o status quando o Serper responde erro', async () => {
    stubFetch({ message: 'Unauthorized' }, 401);

    const search = makeSerperProvider('chave-errada').search('Vale');

    await expect(search).rejects.toBeInstanceOf(SearchRequestError);
    await expect(search).rejects.toMatchObject({ provider: 'Serper', status: 401 });
  });
});

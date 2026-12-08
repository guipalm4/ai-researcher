import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarSearchProvider } from './index.js';

/**
 * Cada teste define todas as variáveis de busca, inclusive as vazias. Assim o resultado não
 * depende de nada que esteja exportado no terminal de quem roda os testes. Texto vazio conta
 * como "não definida", igual a `variavelObrigatoria`.
 */
function stubSearchEnv(env: {
  SEARCH_PROVIDER?: string;
  SERPER_API_KEY?: string;
  GOOGLE_CUSTOM_SEARCH_API_KEY?: string;
  GOOGLE_CUSTOM_SEARCH_CX?: string;
}) {
  vi.stubEnv('SEARCH_PROVIDER', env.SEARCH_PROVIDER ?? '');
  vi.stubEnv('SERPER_API_KEY', env.SERPER_API_KEY ?? '');
  vi.stubEnv('GOOGLE_CUSTOM_SEARCH_API_KEY', env.GOOGLE_CUSTOM_SEARCH_API_KEY ?? '');
  vi.stubEnv('GOOGLE_CUSTOM_SEARCH_CX', env.GOOGLE_CUSTOM_SEARCH_CX ?? '');
}

/** Um fetch fake que guarda para onde foi a chamada, para saber qual provedor foi montado. */
function stubFetch() {
  const fetchFake = vi.fn<(url: string) => Promise<Response>>(
    async () => new Response('{}', { status: 200 }),
  );
  vi.stubGlobal('fetch', fetchFake);
  return fetchFake;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('criarSearchProvider', () => {
  it('usa o Serper quando SEARCH_PROVIDER não está definida', async () => {
    stubSearchEnv({ SERPER_API_KEY: 'chave-serper' });
    const fetchFake = stubFetch();

    await criarSearchProvider().search('Vale');

    expect(fetchFake.mock.calls[0]![0]).toBe('https://google.serper.dev/search');
  });

  it('usa o Google Custom Search quando SEARCH_PROVIDER=google-custom-search', async () => {
    stubSearchEnv({
      SEARCH_PROVIDER: 'google-custom-search',
      GOOGLE_CUSTOM_SEARCH_API_KEY: 'chave-google',
      GOOGLE_CUSTOM_SEARCH_CX: 'id-do-cx',
    });
    const fetchFake = stubFetch();

    await criarSearchProvider().search('Vale');

    expect(fetchFake.mock.calls[0]![0]).toMatch(
      /^https:\/\/www\.googleapis\.com\/customsearch\/v1\?/,
    );
  });

  it('falha nomeando SERPER_API_KEY quando a chave do Serper não existe', () => {
    stubSearchEnv({ SEARCH_PROVIDER: 'serper' });

    expect(() => criarSearchProvider()).toThrow(/SERPER_API_KEY/);
  });

  it('falha nomeando GOOGLE_CUSTOM_SEARCH_API_KEY quando a chave do Google não existe', () => {
    stubSearchEnv({ SEARCH_PROVIDER: 'google-custom-search', GOOGLE_CUSTOM_SEARCH_CX: 'id-do-cx' });

    expect(() => criarSearchProvider()).toThrow(/GOOGLE_CUSTOM_SEARCH_API_KEY/);
  });

  it('falha nomeando GOOGLE_CUSTOM_SEARCH_CX quando o cx não existe', () => {
    stubSearchEnv({
      SEARCH_PROVIDER: 'google-custom-search',
      GOOGLE_CUSTOM_SEARCH_API_KEY: 'chave-google',
    });

    expect(() => criarSearchProvider()).toThrow(/GOOGLE_CUSTOM_SEARCH_CX/);
  });

  it('falha listando as opções válidas quando o provedor é desconhecido', () => {
    stubSearchEnv({ SEARCH_PROVIDER: 'bing', SERPER_API_KEY: 'chave-serper' });

    expect(() => criarSearchProvider()).toThrow(/"bing".*"serper" ou "google-custom-search"/);
  });
});

/**
 * Lê uma variável de ambiente que precisa existir.
 *
 * Falhar aqui, com o nome da variável na mensagem, é melhor do que deixar um `undefined`
 * seguir adiante e virar um erro confuso lá na frente (uma conexão no banco errado,
 * uma chamada à Vertex AI sem modelo).
 */
export function variavelObrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(`Variável de ambiente ${nome} não definida. Veja o .env.example na raiz.`);
  }
  return valor;
}

-- O tipo `vector` vem da extensão pgvector. Ela precisa existir antes de qualquer tabela que use esse tipo.
-- No Cloud SQL já foi habilitada no Bloco A; no Postgres do docker-compose, não. `IF NOT EXISTS` cobre os dois casos.
CREATE EXTENSION IF NOT EXISTS vector;

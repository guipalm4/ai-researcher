# GCP para quem vem da AWS: os comandos que criaram este projeto

Este guia registra, na ordem em que foram executados, os comandos que criaram a infraestrutura do AI Researcher em uma conta GCP nova. Cada etapa explica o que o comando faz, por que ele é necessário e qual é o equivalente mais próximo na AWS.

O `infra/README.md` descreve **o que** existe. Este arquivo explica **como** foi criado e **por quê**.

## Mapa rápido AWS → GCP

| Conceito na AWS | Equivalente no GCP | Diferença que mais confunde |
|---|---|---|
| Conta AWS | Projeto | No GCP, criar um projeto é barato e rápido. É comum ter um por aplicação ou ambiente |
| Conta pagadora (Organizations) | Billing account | É um recurso separado, vinculado a um ou mais projetos |
| `AWS_PROFILE` | `--account` e `--project`, ou `gcloud config configurations` | Conta e projeto são escolhas independentes |
| ECR | Artifact Registry | Um repositório guarda várias imagens, não uma só |
| RDS | Cloud SQL | O acesso externo normalmente passa pelo Cloud SQL Auth Proxy |
| Secrets Manager | Secret Manager | Cada valor é uma versão numerada e imutável |
| IAM role (assumida por um serviço) | Service account | Tem e-mail próprio e é, ao mesmo tempo, identidade e recurso |
| Policy gerenciada | Role | **"Role" não significa a mesma coisa nas duas nuvens** |
| OIDC identity provider + trust policy | Workload Identity Federation | A confiança é dividida em pool, provider e binding |
| App Runner, ou Fargate com ALB | Cloud Run | Escala a zero por padrão |
| S3 + CloudFront, ou Amplify Hosting | Firebase Hosting | Tem CLI e login próprios, separados do `gcloud` |
| AWS Budgets | Cloud Billing Budgets | Nos dois casos, o alerta avisa, mas não bloqueia gastos |
| Bedrock | Vertex AI (sendo renomeada para Gemini Enterprise Agent Platform) | A API precisa ser habilitada no projeto, e a aplicação autentica por ADC, não por chave |

### A diferença mais importante: como o IAM pensa

Na AWS, a pergunta usual é _"o que esta identidade pode fazer?"_. Você anexa policies a um usuário ou a uma role.

No GCP, a pergunta é _"quem pode fazer o quê **neste recurso**?"_. Cada recurso (projeto, secret, serviço) tem uma lista de **bindings**, e cada binding junta duas coisas:

- **member:** quem recebe o acesso, como `user:...`, `serviceAccount:...` ou `allUsers`;
- **role:** um conjunto de permissões, como `roles/run.admin`.

As permissões são herdadas de cima para baixo. Uma role concedida no projeto vale para todos os recursos dele. Uma role concedida em um secret vale só para aquele secret.

## Antes de começar

Os comandos abaixo usam estas variáveis. Troque pelos seus valores:

```bash
export GOOGLE_CLOUD_PROJECT_ID="<seu-project-id>"
export CLOUDSDK_CORE_ACCOUNT="<seu-email-google>"
export BILLING_ACCOUNT_ID="<sua-billing-account>"
```

`CLOUDSDK_CORE_ACCOUNT` define a conta usada pelo `gcloud` naquela sessão do terminal. Na execução original passamos `--account` em cada comando, o que tem o mesmo efeito.

Mantivemos `--project` explícito em todos os comandos, para nunca criar um recurso no projeto errado.

> **Se você usa zsh:** escreva `${VARIAVEL}` com chaves quando houver `:` logo depois. Sem elas, o zsh interpreta `$VARIAVEL:us-central1` como um modificador e altera o valor.

## 1. Conta, projeto e billing

### Conferir a conta ativa

```bash
gcloud auth list
```

Mostra as contas Google autenticadas e qual está ativa. A conta que cria o projeto vira `Owner` dele.

**Na AWS:** `aws sts get-caller-identity`.

### Criar o projeto

```bash
gcloud projects create "${GOOGLE_CLOUD_PROJECT_ID}" --name="AI Researcher Capstone"
```

O projeto é a fronteira de isolamento: recursos, permissões, APIs e custos pertencem a ele.

Um projeto tem três identificadores, e é fácil confundi-los:

| Identificador | Exemplo | Uso |
|---|---|---|
| Nome | `AI Researcher Capstone` | Só exibição, pode mudar |
| Project ID | `meu-projeto-123` | Usado nos comandos. É único em todo o GCP e não pode mudar |
| Número | `123456789012` | Gerado pelo GCP. Aparece em WIF e em service accounts padrão |

**O que deu errado:** a primeira tentativa falhou porque o ID já era de outro projeto. É o mesmo problema dos nomes de bucket do S3, e a solução foi acrescentar um sufixo.

**Na AWS:** criar uma conta nova no Organizations.

### Vincular o billing

```bash
gcloud billing accounts list

gcloud billing projects link "${GOOGLE_CLOUD_PROJECT_ID}" \
  --billing-account="${BILLING_ACCOUNT_ID}"
```

Um projeto novo não tem forma de pagamento. Sem esse vínculo, serviços como Cloud SQL e Cloud Run não podem ser usados. O vínculo em si não custa nada.

**Na AWS:** não há passo equivalente, porque toda conta já nasce com cobrança configurada.

## 2. Habilitar as APIs

```bash
# Serviços principais
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  iamcredentials.googleapis.com \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

# Workload Identity Federation e service account padrão do Compute
gcloud services enable \
  iam.googleapis.com \
  sts.googleapis.com \
  compute.googleapis.com \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

# Conferir o que está ativo
gcloud services list --enabled --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

No GCP, cada serviço precisa ser ligado no projeto antes do primeiro uso. Habilitar não gera custo, só o uso gera.

| API | Para que serve aqui |
|---|---|
| `run` | Cloud Run, onde a API roda |
| `sqladmin` | Criar e administrar o Cloud SQL |
| `artifactregistry` | Guardar as imagens Docker |
| `secretmanager` | Guardar a connection string |
| `iamcredentials` | Emitir credenciais temporárias de service account |
| `iam` | Criar service accounts e o pool da WIF |
| `sts` | Trocar o token do GitHub por um token do GCP |
| `compute` | Cria a service account padrão, usada pelo Cloud Run em execução |

**Na AWS:** não existe equivalente direto. Os serviços já vêm disponíveis, e o controle é feito por IAM. Se um comando do `gcloud` falhar com `SERVICE_DISABLED`, é este passo que falta.

## 3. Artifact Registry

```bash
gcloud artifacts repositories create ai-researcher \
  --repository-format=docker \
  --location=us-central1 \
  --description="Imagens Docker do AI Researcher" \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

Cria o repositório que recebe a imagem da API a cada deploy. O endereço de uma imagem segue este formato:

```
us-central1-docker.pkg.dev/<project-id>/ai-researcher/api:<tag>
└── região ──┘                └─ projeto ─┘└─ repositório ─┘└ imagem ┘
```

O formato é escolhido na criação, porque o Artifact Registry também guarda pacotes npm, Maven e Python, entre outros.

**Na AWS:** ECR. Lá, cada repositório corresponde a uma imagem. Aqui, um repositório agrupa várias.

## 4. Cloud SQL

### Criar a instância

```bash
gcloud sql instances create ai-researcher-db \
  --database-version=POSTGRES_16 \
  --edition=enterprise \
  --tier=db-f1-micro \
  --region=us-central1 \
  --availability-type=zonal \
  --storage-type=SSD \
  --storage-size=10GB \
  --no-backup \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

**É aqui que a cobrança contínua começa.** A instância é o único recurso deste guia com custo relevante mesmo sem uso.

| Flag | Significado | Na AWS |
|---|---|---|
| `--edition=enterprise` | Edição que aceita os tiers pequenos | Sem equivalente direto |
| `--tier=db-f1-micro` | Menor máquina, com CPU compartilhada | Instance class, como `db.t4g.micro` |
| `--availability-type=zonal` | Uma zona só, sem réplica de failover | Single-AZ. `regional` seria Multi-AZ |
| `--no-backup` | Sem backup automático. Aceitável no curso, não em produção | Backup retention igual a 0 |

A instância recebe um IP público, mas nenhuma rede foi autorizada, então conexões diretas são recusadas. O acesso passa pelo Cloud SQL Auth Proxy, explicado adiante.

**Na AWS:** RDS. A instância sem redes autorizadas lembra um RDS público cujo security group não libera ninguém.

### Criar o banco

```bash
gcloud sql databases create ai_researcher \
  --instance=ai-researcher-db \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

A instância é o servidor. Este comando cria o banco lógico dentro dele, como um `CREATE DATABASE`.

### Criar o usuário e o secret

```bash
(
  set -euo pipefail
  export CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1

  DB_PASSWORD="$(openssl rand -hex 32)"

  printf 'postgresql://app_user:%s@/ai_researcher?host=/cloudsql/%s:us-central1:ai-researcher-db' \
    "${DB_PASSWORD}" "${GOOGLE_CLOUD_PROJECT_ID}" |
    gcloud secrets create database-url \
      --replication-policy=automatic \
      --data-file=- \
      --project="${GOOGLE_CLOUD_PROJECT_ID}"

  gcloud sql users create app_user \
    --instance=ai-researcher-db \
    --password="${DB_PASSWORD}" \
    --project="${GOOGLE_CLOUD_PROJECT_ID}"
)
```

O bloco gera a senha, grava a connection string no Secret Manager e cria o usuário com a mesma senha. Vale entender cada decisão:

- **Parênteses em volta:** criam um subshell. Quando ele termina, a variável `DB_PASSWORD` deixa de existir.
- **`openssl rand -hex 32`:** 256 bits aleatórios em hexadecimal, sem caracteres que quebrariam a URL.
- **`--data-file=-`:** lê o valor da entrada padrão, sem criar arquivo temporário.
- **Secret antes do usuário:** se a criação do usuário falhar, a senha já está guardada e dá para repetir só essa parte.
- **`host=/cloudsql/...`:** não é um endereço de rede. É o caminho de um socket Unix que o Cloud Run monta dentro do container.

**O que deu errado:** na primeira execução, faltava a linha `CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1`. O `gcloud` grava os argumentos de cada comando em `~/.config/gcloud/logs/`, e a senha foi parar lá em texto puro. Tivemos que mascará-la no arquivo.

**Cuidado que resta:** usuários criados pelo `gcloud` entram no papel `cloudsqlsuperuser`. Isso facilita criar a extensão no próximo passo, mas é mais do que a aplicação precisa em produção.

**Na AWS:** Secrets Manager. Aqui, cada alteração cria uma versão nova (`1`, `2`, ...), e `latest` aponta para a mais recente.

### Habilitar o pgvector

```bash
(
  set -euo pipefail
  export CLOUDSDK_CORE_DISABLE_FILE_LOGGING=1

  cloud-sql-proxy --gcloud-auth --port 5433 \
    "${GOOGLE_CLOUD_PROJECT_ID}:us-central1:ai-researcher-db" &
  PROXY_PID=$!
  trap 'kill "$PROXY_PID"' EXIT

  export PGPASSWORD="$(
    gcloud secrets versions access latest --secret=database-url \
      --project="${GOOGLE_CLOUD_PROJECT_ID}" |
      sed -E 's#^postgresql://app_user:([^@]+)@.*#\1#'
  )"

  for _ in {1..20}; do
    pg_isready -q -h 127.0.0.1 -p 5433 && break
    sleep 1
  done

  psql -h 127.0.0.1 -p 5433 -U app_user -d ai_researcher -v ON_ERROR_STOP=1 \
    -c 'CREATE EXTENSION IF NOT EXISTS vector;' \
    -c "SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';"
)
```

O pgvector já vem instalado no Cloud SQL, mas precisa ser habilitado em cada banco. Para isso é preciso conectar, e quem abre o caminho é o **Cloud SQL Auth Proxy**:

1. O proxy abre a porta `5433` na sua máquina.
2. Ele se autentica no GCP com a sua conta do `gcloud`.
3. O tráfego segue criptografado até a instância.
4. O `psql` conecta em `127.0.0.1`, como se o banco fosse local.

O `trap` encerra o proxy no fim, mesmo que o `psql` falhe.

**Na AWS:** o mais próximo é um port forwarding via SSM Session Manager. Apesar do nome parecido, **não é o RDS Proxy**, que serve para pool de conexões.

## 5. Workload Identity Federation

O GitHub Actions precisa de permissão para fazer deploy. O jeito antigo era gerar uma chave de service account e colá-la nos secrets do GitHub, como se faz com access keys na AWS. Essa chave não expira sozinha e pode vazar.

Com a WIF, não existe chave. A cada execução:

1. O GitHub emite um token que diz _"esta execução é do repositório X"_.
2. O GCP confere a assinatura e o repositório.
3. O GCP devolve uma credencial temporária da service account de deploy.

**Na AWS:** é o mesmo fluxo do OIDC provider do GitHub com `sts:AssumeRoleWithWebIdentity`.

### Criar o pool e o provider

```bash
gcloud iam workload-identity-pools create github-actions-pool \
  --location=global \
  --display-name="GitHub Actions" \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

gcloud iam workload-identity-pools providers create-oidc github-actions-provider \
  --location=global \
  --workload-identity-pool=github-actions-pool \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="attribute.repository == '<dono>/<repositorio>'" \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

- **Pool:** um grupo de identidades externas.
- **Provider:** diz em qual emissor de tokens confiar, no caso o GitHub.
- **`--attribute-mapping`:** copia campos do token do GitHub para atributos que o GCP entende.
- **`--attribute-condition`:** recusa qualquer token que não venha do seu repositório. **Sem uma condição, tokens de qualquer repositório do GitHub seriam aceitos pelo provider.**

Use o repositório que realmente roda o workflow. Em um fork, é o seu, não o original.

**Na AWS:** o provider é o IAM OIDC identity provider. A condição corresponde ao `Condition` sobre `token.actions.githubusercontent.com:sub` na trust policy.

### Criar a service account e dar as roles

```bash
gcloud iam service-accounts create github-actions-deployer \
  --display-name="GitHub Actions Deployer" \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

DEPLOYER="github-actions-deployer@${GOOGLE_CLOUD_PROJECT_ID}.iam.gserviceaccount.com"

for ROLE in run.admin artifactregistry.writer iam.serviceAccountUser \
            cloudsql.client secretmanager.secretAccessor firebasehosting.admin; do
  gcloud projects add-iam-policy-binding "${GOOGLE_CLOUD_PROJECT_ID}" \
    --member="serviceAccount:${DEPLOYER}" \
    --role="roles/${ROLE}" \
    --condition=None \
    --format=none
done
```

| Role | O que permite |
|---|---|
| `run.admin` | Criar e atualizar serviços no Cloud Run |
| `artifactregistry.writer` | Enviar imagens Docker |
| `iam.serviceAccountUser` | Publicar um serviço que roda com outra service account. É o `iam:PassRole` da AWS |
| `cloudsql.client` | Conectar ao Cloud SQL |
| `secretmanager.secretAccessor` | Ler o valor dos secrets |
| `firebasehosting.admin` | Publicar o frontend |

O `infra/README.md` também lista `cloudbuild.builds.editor`. Ficou de fora porque o workflow atual monta a imagem no próprio runner e não usa o Cloud Build.

**Na AWS:** criar uma IAM role e anexar policies gerenciadas a ela.

### Autorizar o repositório a usar a service account

```bash
PROJECT_NUMBER="$(gcloud projects describe "${GOOGLE_CLOUD_PROJECT_ID}" \
  --format='value(projectNumber)')"

gcloud iam service-accounts add-iam-policy-binding "${DEPLOYER}" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github-actions-pool/attribute.repository/<dono>/<repositorio>" \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

Este é o elo final. Note que o binding é feito **na service account**: aqui ela é o recurso, e a pergunta é _"quem pode se passar por ela?"_. O `principalSet` representa todas as execuções daquele repositório.

O caminho usa o **número** do projeto, não o ID.

**Na AWS:** é o `Principal` da trust policy da role.

### Guardar os identificadores no GitHub

```bash
REPO="<dono>/<repositorio>"

gh variable set GCP_PROJECT_ID --repo "${REPO}" --body "${GOOGLE_CLOUD_PROJECT_ID}"

gh variable set GCP_WIF_PROVIDER --repo "${REPO}" \
  --body "projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github-actions-pool/providers/github-actions-provider"

gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --repo "${REPO}" --body "${DEPLOYER}"
```

São **variáveis**, não secrets, porque nenhum desses valores dá acesso a nada sozinho. O `deploy.yml` lê as três, então o mesmo código funciona em qualquer conta.

## 6. Permissão da aplicação em execução

```bash
gcloud secrets add-iam-policy-binding database-url \
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

Há **duas** service accounts na história, e confundi-las é um erro comum:

| Service account | Quando age | Na AWS |
|---|---|---|
| `github-actions-deployer` | Durante o deploy | Role usada pelo pipeline |
| `<numero>-compute@developer...` | Enquanto a API roda | Task role do ECS, ou execution role da Lambda |

A segunda é a padrão do Compute, criada pelo GCP. Sem este binding, o deploy falha porque o Cloud Run não consegue ler o `database-url`.

O acesso foi dado **só neste secret**, não no projeto inteiro. Para ver as roles que a conta já tem no projeto:

```bash
gcloud projects get-iam-policy "${GOOGLE_CLOUD_PROJECT_ID}" \
  --flatten="bindings[].members" \
  --filter="bindings.members:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --format="value(bindings.role)"
```

No nosso caso, a resposta foi `roles/editor`, concedida automaticamente. Ela cobre a conexão ao Cloud SQL, mas é ampla demais para produção. O ideal seria uma service account própria, só com `cloudsql.client` e acesso ao secret.

## 7. Firebase Hosting

```bash
gcloud services enable \
  firebase.googleapis.com \
  firebasehosting.googleapis.com \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

npx firebase-tools login --project "${GOOGLE_CLOUD_PROJECT_ID}"

npx firebase-tools projects:addfirebase "${GOOGLE_CLOUD_PROJECT_ID}" \
  --project "${GOOGLE_CLOUD_PROJECT_ID}"

npx firebase-tools hosting:sites:list --project "${GOOGLE_CLOUD_PROJECT_ID}"
```

O Firebase é uma camada sobre o mesmo projeto GCP, com console, CLI e login próprios. O Hosting serve os arquivos do Angular por CDN, com HTTPS, em `https://<project-id>.web.app`.

O `firebase.json` versionado encaminha `/api/**` para o Cloud Run. Assim, frontend e API ficam no mesmo domínio, e não é preciso configurar CORS.

**O que deu errado:**

- **`Invalid project id`:** o CLI lê o `.firebaserc`, que tem um placeholder. Por isso o `--project` aparece até no `login`.
- **`403 PERMISSION_DENIED` no `addfirebase`:** provavelmente porque a conta ainda não tinha aceitado os termos do Firebase. Resolvemos adicionando o Firebase ao projeto existente pelo [console](https://console.firebase.google.com).

**Não rode `firebase init hosting` neste repositório.** Ele pode sobrescrever o `firebase.json` e apagar o encaminhamento de `/api/**`.

**Na AWS:** S3 com CloudFront. O encaminhamento de `/api/**` corresponde a um behavior do CloudFront apontando para outra origem.

## 8. Primeiro deploy

```bash
git push origin main
gh run list --repo "${REPO}" --workflow deploy.yml --limit 1
gh run watch <id-da-execucao> --repo "${REPO}" --exit-status
```

O serviço do Cloud Run não foi criado à mão. O `deploy.yml` faz isso no primeiro push na `main`:

1. Roda build, testes e lint.
2. Autentica no GCP pela WIF.
3. Monta a imagem e envia para o Artifact Registry.
4. Publica a API no Cloud Run, com o secret `database-url` na variável `DATABASE_URL` e a instância do Cloud SQL conectada por socket.
5. Publica o Angular no Firebase Hosting.

**O que deu errado:** em um fork, o GitHub mantém os workflows desligados até o dono autorizar na aba **Actions**. Antes disso, o push não dispara nada e nenhum erro aparece.

### Tornar a API pública

```bash
gcloud run services add-iam-policy-binding ai-researcher-api \
  --region=us-central1 \
  --member=allUsers \
  --role=roles/run.invoker \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

Um serviço do Cloud Run nasce privado: sem este binding, o `/api/health` respondia `403`. O member `allUsers` significa qualquer pessoa na internet, sem login.

Isso é aceitável enquanto a única rota é `/api/health`. Reavalie antes de publicar rotas que chamam LLM, porque cada requisição passará a ter custo.

Para desfazer, use o mesmo comando com `remove-iam-policy-binding`.

**Na AWS:** uma Lambda Function URL com `AuthType: NONE`.

### Verificar

```bash
curl "https://${GOOGLE_CLOUD_PROJECT_ID}.web.app/api/health"
# {"status":"ok","database":"ok"}

pnpm capstone:check --url "https://${GOOGLE_CLOUD_PROJECT_ID}.web.app"
```

O `"database":"ok"` confirma a cadeia inteira: Hosting → Cloud Run → secret → Cloud SQL.

## 9. Alerta de orçamento

```bash
gcloud billing accounts describe "${BILLING_ACCOUNT_ID}" --format="value(currencyCode)"

gcloud services enable billingbudgets.googleapis.com \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

gcloud billing budgets create \
  --billing-account="${BILLING_ACCOUNT_ID}" \
  --display-name="AI Researcher - alerta mensal" \
  --budget-amount=80BRL \
  --calendar-period=month \
  --filter-projects="projects/${GOOGLE_CLOUD_PROJECT_ID}" \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=0.9 \
  --threshold-rule=percent=1.0 \
  --threshold-rule=percent=1.0,basis=forecasted-spend \
  --billing-project="${GOOGLE_CLOUD_PROJECT_ID}"
```

- **Moeda:** precisa ser a da billing account, por isso a consulta antes.
- **`--filter-projects`:** conta só os gastos deste projeto.
- **`basis=forecasted-spend`:** avisa quando a previsão do mês passa do limite, antes de o gasto acontecer.

O orçamento fica na billing account, não no projeto. Ele **avisa por e-mail, mas não interrompe nada**.

**Na AWS:** AWS Budgets, com alertas de gasto real e previsto.

## 10. Vertex AI (embeddings do seed)

Esta etapa entrou no Bloco D, não no A. O `pnpm seed` gera o embedding de cada parágrafo do corpus chamando o modelo `gemini-embedding-001` na Vertex AI, e a API ainda não estava ligada no projeto.

```bash
gcloud services enable aiplatform.googleapis.com \
  --project="${GOOGLE_CLOUD_PROJECT_ID}"

# Conferir
gcloud services list --enabled --project="${GOOGLE_CLOUD_PROJECT_ID}" | grep aiplatform
# aiplatform.googleapis.com    Agent Platform API
```

O nome exibido já é "Agent Platform API", reflexo da renomeação da Vertex AI para Gemini Enterprise Agent Platform. O nome técnico da API e os endpoints continuam os mesmos.

Não há recurso para criar, como instância ou endpoint. Os modelos Gemini são gerenciados pelo Google: basta a API estar ligada e quem chama ter permissão.

**Como a aplicação se autentica:** por Application Default Credentials (ADC), nunca por chave em arquivo.

- **Na sua máquina:** o ADC vem de `gcloud auth application-default login`. Esse login é diferente do `gcloud auth login`: o primeiro serve às bibliotecas da aplicação, o segundo ao próprio `gcloud`. Se o ADC estiver logado na conta dona do projeto, ela já tem permissão para chamar a Vertex AI. Confira a conta, porque os dois logins podem ficar em contas diferentes (ver "O que deu errado" abaixo).
- **No Cloud Run:** a chamada sai com a service account de execução (ver seção 6). Hoje ela tem `roles/editor`, que provavelmente já cobre a Vertex AI. Isso só será confirmado quando a API em produção começar a gerar embeddings. A role específica seria `roles/aiplatform.user`.

As variáveis que o código lê ficam no `.env`, documentadas no `.env.example`:

```bash
MODEL_EMBEDDING=gemini-embedding-001
GOOGLE_CLOUD_PROJECT_ID=<seu-project-id>
GOOGLE_CLOUD_LOCATION=us-central1
```

**O que deu errado:** o primeiro `pnpm seed` falhou com `403 IAM_PERMISSION_DENIED`, sem a permissão `aiplatform.endpoints.predict`. A causa foi confirmada: o `gcloud auth login` e o `gcloud auth application-default login` estavam em **contas Google diferentes**. A conta do `gcloud` era `Owner` do projeto, e foi ela que habilitou a API. A conta do ADC, que é a que o seed usa, não tinha nenhuma role no projeto. Para conferir:

```bash
# Conta que o gcloud usa
gcloud config get-value account

# Conta que as bibliotecas da aplicação usam (ADC)
curl -s "https://oauth2.googleapis.com/tokeninfo?access_token=$(gcloud auth application-default print-access-token)" | grep email
```

Resolvemos refazendo o `gcloud auth application-default login` com a conta dona do projeto. Não demos role à outra conta: isso abriria o projeto a uma conta que não deveria estar nele.

A mensagem do LangChain mostra só `status code 403`, sem o motivo. Para ver o motivo, repetimos a mesma chamada com `curl`, usando o token do ADC no header `Authorization: Bearer`.

**Duas armadilhas que o código já evita** (`packages/agent/src/providers/embeddings.ts`):

- **`GOOGLE_API_KEY` no ambiente:** quem já usou o Gemini pelo AI Studio costuma ter essa variável definida. A biblioteca `@langchain/google-vertexai` usa essa chave mesmo para a Vertex AI, que só aceita ADC, e a chamada falha com `401`. O código passa `apiKey: ''` para forçar o ADC. Esse erro foi observado em outra máquina que montou este mesmo projeto; aqui ele foi evitado antes de acontecer.
- **`GOOGLE_CLOUD_PROJECT` ambígua:** várias ferramentas do Google leem essa variável sozinhas, e ela pode estar apontando para outro projeto. Por isso o código usa `GOOGLE_CLOUD_PROJECT_ID`, a mesma deste guia.

**Na AWS:** Amazon Bedrock. Lá também é preciso liberar o acesso aos modelos na conta antes do primeiro uso, e a aplicação autentica pela role da própria identidade, não por chave.

## Quanto custa deixar ligado

| Recurso | Cobra parado? |
|---|---|
| Cloud SQL | **Sim**, cerca de US$ 9 a 13 por mês (estimativa) |
| Artifact Registry | Só pelo armazenamento acima da cota gratuita |
| Cloud Run | Não, porque escala a zero |
| Firebase Hosting e Secret Manager | Devem ficar na cota gratuita neste volume |
| WIF, IAM e APIs habilitadas | Não |
| Vertex AI (embeddings) | Não, cobra por token enviado. Um `pnpm seed` completo, com 80 parágrafos curtos, deve custar uma fração de centavo de dólar (estimativa) |

**Pausar o Cloud SQL quase não economiza.** Com a instância parada, o disco continua sendo cobrado e o IP público passa a ser cobrado também. Para zerar o custo, é preciso apagar a instância.

## Comandos para explorar e para remover

Estes comandos não fizeram parte da criação, mas ajudam a entender e a encerrar o projeto.

Só leitura:

```bash
gcloud run services describe ai-researcher-api --region=us-central1 --project="${GOOGLE_CLOUD_PROJECT_ID}"
gcloud run services logs read ai-researcher-api --region=us-central1 --project="${GOOGLE_CLOUD_PROJECT_ID}"
gcloud sql instances list --project="${GOOGLE_CLOUD_PROJECT_ID}"
gcloud secrets versions list database-url --project="${GOOGLE_CLOUD_PROJECT_ID}"
```

**Destrutivos**, leia antes de rodar:

```bash
# Apaga só o banco e todos os dados dele
gcloud sql instances delete ai-researcher-db --project="${GOOGLE_CLOUD_PROJECT_ID}"

# Apaga o projeto inteiro, com tudo que existe nele
gcloud projects delete "${GOOGLE_CLOUD_PROJECT_ID}"
```

Apagar o projeto é a forma mais simples de garantir que nada ficou cobrando, e uma vantagem de ter um projeto por aplicação. Há um período de cerca de 30 dias em que ele ainda pode ser restaurado, mas o ID não pode ser reutilizado depois.

## Os cinco aprendizados principais

1. **O projeto é a unidade de tudo.** Pense nele como uma conta AWS pequena e descartável.
2. **API desligada é o primeiro suspeito** quando um comando falha em um projeto novo.
3. **Role no GCP é um conjunto de permissões.** Quem faz o papel da IAM role da AWS é a service account.
4. **Permissões ficam no recurso.** Conceda no nível mais específico que resolver, como no secret em vez do projeto.
5. **Deploy e execução usam identidades diferentes.** Quando algo falha por permissão, descubra primeiro qual das duas está agindo.

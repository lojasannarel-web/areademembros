# Área de Membros, Desafio Pilates Cristão

App web completo, zero dependências, Node 18 ou maior. Publicação na Vercel com banco e arquivos no Supabase, tudo em plano gratuito. Login e senha com hash scrypt, sessão por cookie com token guardado em hash, papéis admin e aluna, módulos e aulas em vídeo, materiais em PDF, progresso por aula, níveis de acesso 1, 2 e 3, admin completo e liberação automática por endpoint.

## Como funciona por dentro

- `public/index.html`: a tela da aluna e do admin, mobile primeiro, fonte grande.
- `lib/app.js`: todas as rotas da API, login, conteúdo, progresso, admin e liberação automática.
- `lib/store.js`: camada de dados. Com as variáveis do Supabase, banco e arquivos ficam no Supabase. Sem elas, cai para o modo local em JSON, só para teste.
- `api/[...path].js`: função serverless da Vercel que responde as rotas `/api/*`.
- `supabase/schema.sql`: tabelas, índices, segurança e bucket, pronto para colar no Supabase.
- A service role key do Supabase só existe no servidor, nas variáveis da Vercel. Nunca vai para o navegador e nunca fica no código.
- Arquivos sobem do navegador direto para o Supabase Storage com URL assinada, sem passar pela Vercel. A leitura usa link assinado de 1 hora, bucket privado.
- Vídeo longo: suba no YouTube como não listado ou no Vimeo e cole o link na aula. Upload direto serve para capa, PDF, áudio e vídeo curto, até 50 MB por arquivo no plano gratuito.

## Publicar passo a passo

### 1. Criar o projeto no Supabase

1. Entre em supabase.com, crie a conta e um projeto novo no plano gratuito. Guarde a senha do banco que você definir na criação.
2. No menu do projeto, abra **SQL Editor**, cole o conteúdo inteiro de `supabase/schema.sql` e clique em **Run**. Isso cria as tabelas, a segurança e o bucket privado `area-membros`, já com os 5 módulos iniciais da escada.
3. Abra **Settings**, depois **API**. Copie dois valores: **Project URL** e a chave **service_role**. É essa chave que o servidor usa. Não use a chave anon e não compartilhe a service_role com ninguém.

### 2. Publicar na Vercel

1. Suba esta pasta `area-de-membros` para um repositório seu no GitHub, ou use a CLI da Vercel na pasta com `npx vercel`.
2. Na Vercel, **Add New Project**, importe o repositório. Se a área estiver dentro de uma pasta maior, defina **Root Directory** como a pasta `area-de-membros`. Framework preset: **Other**. Sem comando de build.
3. Antes de publicar, abra **Environment Variables** e preencha, usando `.env.example` como modelo:
   - `SUPABASE_URL`: a Project URL do passo anterior.
   - `SUPABASE_SERVICE_ROLE_KEY`: a chave service_role.
   - `SUPABASE_BUCKET`: `area-membros`.
   - `ADMIN_EMAIL`: seu e-mail de admin.
   - `ADMIN_PASSWORD`: senha forte que você escolhe para o admin.
   - `PROVISION_SECRET`: uma chave longa e secreta, inventada por você, para a liberação automática.
   - `PUBLIC_URL`: o endereço final da Vercel, por exemplo `https://seu-projeto.vercel.app`. Se ainda não souber, publique, copie o endereço e ajuste a variável, depois publique de novo.
4. Clique em **Deploy**. No primeiro acesso, o app cria o admin inicial com `ADMIN_EMAIL` e `ADMIN_PASSWORD` e confere os módulos iniciais.

### 3. Primeiro uso

1. Abra o endereço da Vercel e entre com o e-mail e a senha de admin.
2. Em **Módulos e aulas**, abra o módulo Destrava 21, crie a primeira aula, cole o link do vídeo ou suba o arquivo, suba o PDF se tiver, e salve.
3. Use **Ver como aluna** para conferir como ela vê.
4. Teste a liberação automática com o comando da seção abaixo, trocando os valores, e entre como a aluna de teste com a senha retornada.

## Rodar local para teste

Sem Supabase, modo local em JSON:

```bash
cd area-de-membros
ADMIN_EMAIL=voce@exemplo.com ADMIN_PASSWORD=troque-esta-senha PROVISION_SECRET=uma-chave-longa node server.js
```

Abre http://localhost:3210. Banco em `data/db.json` e uploads em `uploads/`, só para teste no seu computador.

Com Supabase de teste, defina também `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` de um projeto separado e rode o mesmo comando. O comportamento é igual ao da Vercel.

## Níveis de acesso

- Nível 1, base R$9,90: Destrava 21, Biblioteca de Movimentos na Parede, Mapa das 21 Manhãs e Manhãs com Deus.
- Nível 2, R$14,90: tudo do nível 1 mais Aperta o Play e SOS Joelho e Coluna.
- Nível 3, R$19,90: tudo mais Destrava Coluna em 30 Dias, Pernas Firmes, Barriga Leve, 365 Dias de Devocional e Orações pela Família.

Cada módulo tem seu nível no admin. Aluna só vê módulo do nível dela para baixo.

## Liberação automática ligada à Leona

Endpoint pronto e testado:

```
POST /api/provision
Header: x-provision-secret: SUA_CHAVE
Body JSON: { "name": "Nome da aluna", "email": "ela@exemplo.com", "level": 1, "phone": "5541999999999" }
```

Resposta: conta criada com senha gerada, ou nível atualizado se a conta já existir, mais `message` pronta para mandar no WhatsApp com link, e-mail e senha.

Teste rápido depois de publicar:

```bash
curl -X POST https://seu-projeto.vercel.app/api/provision \
  -H "Content-Type: application/json" \
  -H "x-provision-secret: SUA_CHAVE" \
  -d '{"name":"Aluna Teste","email":"teste@exemplo.com","level":1}'
```

Como ligar na Leona, em ordem:
1. Publicar a área e definir `PROVISION_SECRET` e `PUBLIC_URL` na Vercel.
2. No fluxo 243175, depois do comprovante confirmado, pedir o e-mail da aluna e salvar em variável.
3. Chamar o endpoint com nome, e-mail e nível conforme o valor pago: R$9,90 nível 1, R$14,90 nível 2, R$19,90 nível 3, completar de R$3 sobe um nível.
4. Mandar a `message` retornada no WhatsApp dela.

Ponto ainda não provado: se a Leona dispara chamada HTTP externa no meio do fluxo ou se é preciso um serviço ponte lendo as vendas novas pela API dela. O endpoint está pronto dos dois jeitos, falta confirmar a ponte e testar com uma compra real de teste.

## Admin

Entrando como admin: criar, editar, ordenar e apagar módulos e aulas, subir capa, vídeo e PDF ou colar link de vídeo, criar aluna manualmente com senha gerada, mudar nível, pausar e liberar acesso, gerar nova senha e ver progresso de cada aluna. Botão Ver como aluna mostra a área do jeito que ela vê.

## Custos e limites do plano gratuito

- Vercel gratuito: suficiente para o teste e as primeiras alunas.
- Supabase gratuito: banco e Storage com folga para começar. Arquivo de até 50 MB por upload.
- Vídeo longo por link não listado economiza Storage e banda. É o caminho recomendado para as aulas.
- Se um dia o volume crescer, o primeiro custo provável é Storage e banda de vídeo, e dá para decidir com o lucro na mão.

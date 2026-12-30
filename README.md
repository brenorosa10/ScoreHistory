# ScoreHistory

Monorepo com API ASP.NET Core 10 e frontend React (Vite + Tailwind CSS + shadcn/ui).

```
/backend   API ASP.NET Core com autenticação JWT
/frontend  React + Vite + Tailwind CSS + shadcn/ui
```

## Requisitos

- Node.js 26+
- .NET SDK 10

## Como rodar

Backend (http://localhost:5247):

```bash
dotnet run --project backend/ScoreHistory.Api.csproj --launch-profile http
```

Frontend (http://localhost:5173), com proxy para `/api`:

```bash
cd frontend
npm install
npm run dev
```

Ou, na raiz do repositório: `npm run dev:frontend`.

## Rotas da API

| Método | Rota | Auth |
| --- | --- | --- |
| POST | `/api/users` | público (criação de usuário) |
| GET | `/api/users/{id}` | Bearer JWT (somente o próprio usuário) |
| POST | `/api/auth/login` | público |
| POST | `/api/auth/forgot-password` | público (resposta genérica, limite de 5 pedidos a cada 15 minutos por IP) |
| POST | `/api/auth/reset-password` | público (token de uso único, 30 minutos, guardado só como hash SHA-256) |
| POST | `/api/auth/change-password` | Bearer JWT |
| GET | `/api/auth/me` | Bearer JWT |

Em Development, a API cria a conta `admin@scorehistory.local` somente se `Demo__Password` estiver definida. Fora de Development essa conta, se existir, fica desativada no startup.

A chave JWT local de desenvolvimento está em `backend/appsettings.Development.json`. Em produção, defina `Jwt__Key` com no mínimo 32 bytes. O token vale 7 dias e deixa de valer quando a senha muda.

## E-mail (redefinição de senha)

O envio usa SMTP. Sem essas variáveis o pedido de “esqueci minha senha” continua respondendo de forma genérica e não quebra o app; o e-mail só não sai.

| Variável | Função |
| --- | --- |
| `Smtp__Host` | servidor SMTP (vazio = desligado) |
| `Smtp__Port` | porta, padrão 587 |
| `Smtp__User` / `Smtp__Password` | autenticação, se o servidor exigir |
| `Smtp__From` | remetente |
| `Smtp__EnableSsl` | `true` ou `false` |
| `App__PublicUrl` | origem do link, por exemplo `https://scorehistory.tech` |

O link aponta para `/redefinir-senha?token=...`. O token em claro não é gravado no banco.

## Banco (Supabase Postgres)

A API usa PostgreSQL. A connection string fica em `backend/appsettings.Local.json` (arquivo local, fora do git):

```json
{
  "ConnectionStrings": {
    "Default": "Host=aws-0-REGION.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.PROJECT;Password=YOUR-PASSWORD;SSL Mode=Require;Trust Server Certificate=true"
  }
}
```

No primeiro `dotnet run`, a tabela `users` é criada e o usuário de desenvolvimento é inserido se ainda não existir.

## Deploy na VPS (junto com o Astro)

O nginx de borda fica em `~/proxy` (cópia de `Projeto_TCC/deploy/proxy`). Ele escuta 80/443 e encaminha:

- `scorehistory.tech` → container `scorehistory-frontend`
- `astroarq.online` → container `astro-frontend`

Neste compose **não** publique 80/443. O nginx interno do frontend só faz proxy de `/api` para o backend.

1. DNS: `scorehistory.tech` e `www.scorehistory.tech` → IP da VPS (sem AAAA de parking).
2. Na VPS: `docker network create proxy` (uma vez).
3. Suba o proxy: copie `Projeto_TCC/deploy/proxy/` para `~/proxy`, preencha `CERTBOT_EMAIL` e rode `./obter-certs.sh`.
4. Neste repositório: `.env` a partir de `env.example`, com `Cors__Origins=https://scorehistory.tech`.
5. `./scripts/deploy.sh` (ou `docker compose up -d --build --remove-orphans`)

`--remove-orphans` remove o Caddy antigo, se ainda existir na VPS.

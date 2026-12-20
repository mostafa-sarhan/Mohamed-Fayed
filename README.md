# Course platform

An online course platform for a single instructor. The owner uploads recorded
video lessons with optional files; students pay, then watch.

This is the **foundation step**: the design system, an Express API with a health
check, and a Postgres container. There is no auth, no payments, no video and no
database models yet.

## Running it

You need Node 22 or newer, npm and Docker.

```bash
# 1. Database
docker compose up -d                 # Postgres on localhost:5433

# 2. API
cd server
cp .env.example .env                 # defaults already match docker-compose
npm install
npm run dev                          # http://localhost:4000

# 3. Client
cd ../client
npm install
npm run dev                          # http://localhost:5173/design
```

`GET http://localhost:4000/api/health` answers `{ "ok": true, "db": true }` once
Postgres is up. In development the client calls `/api` on its own origin and Vite
proxies it to the server, so cookies stay first-party.

### Checks

```bash
cd server && npm run typecheck && npm run build
cd client && npm run typecheck && npm run build
```

### Not a git repository yet

Run `git init && git add . && git commit -m "Foundation and design system"` in
this folder when you are ready; `.gitignore` is already in place.

## Folder structure

```
course-platform/
├── docker-compose.yml        Postgres for local development, nothing else
├── server/
│   ├── prisma/               Prisma schema (generator and datasource only so far)
│   └── src/
│       ├── config/           Zod-validated env, Prisma client
│       ├── middlewares/      Request validation, error handler, 404
│       ├── modules/          One folder per feature; health is the only one
│       │   └── health/       routes → controller → service
│       ├── utils/            AppError
│       ├── routes.ts         Mounts every module under /api
│       ├── app.ts            Express app: CORS, JSON, routes, error handling
│       └── server.ts         Starts the server, handles shutdown
└── client/
    ├── public/fonts/         Instrument Sans variable fonts
    └── src/
        ├── styles/           tokens.css (design tokens), globals.css (type, components)
        ├── components/ui/    Button, TextLink, Accordion, Field, StatusBadge, ThemeToggle
        ├── lib/              theme.ts (light/dark), api.ts (typed fetch wrapper)
        ├── pages/            DesignPage — the /design style guide
        ├── router.tsx        Routes
        └── main.tsx          Entry point
```

## Conventions

### Server modules

Every feature is `modules/<name>/` with `<name>.routes.ts`, `.controller.ts`,
`.service.ts` and, once it takes input, `.schema.ts`.

- **routes** — the URLs, with `validate({ body, params, query })` in front of any
  handler that takes input.
- **controller** — reads the request, calls the service, sends the response.
  Never touches Prisma.
- **service** — business logic and Prisma. Never touches `req` or `res`.
- **schema** — Zod schemas for body, params and query.

Errors are thrown as `AppError(status, code, message)`. One error handler turns
every failure into `{ "error": { "code", "message" } }`; a Zod failure answers
422 and adds `issues`.

### Design system

Colours live as CSS variables in `src/styles/tokens.css`: light on `:root` and
`[data-theme="light"]`, dark on `[data-theme="dark"]`. `tailwind.config.ts` maps
them to utilities (`bg-paper`, `text-ink`, `border-rule-strong`, `bg-green`…),
so dark mode is one attribute on `<html>` and there are no `dark:` classes.
Components use the `fy-` classes from `globals.css`.

Square corners everywhere. Green only on the primary action. No shadows, no
gradients. Every animation stops under `prefers-reduced-motion`, tap targets are
at least 44px, and focus is always visible.

Open `/design` to see every colour token, the type scale and every component in
both themes.
# Mohamed-Fayed

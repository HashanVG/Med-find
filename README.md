# Medi Finder

Expo SDK 54 app for customers, pharmacies and administrators. Supabase provides authentication, storage and PostgreSQL. Checkout uses simulated payments.

## Project map

| Directory | Contents |
| --- | --- |
| [frontend/app](frontend/app) | Expo Router layouts and screens grouped by role |
| [frontend/components](frontend/components) | Shared views, map pickers, order history and chat |
| [frontend](frontend) | Assets, hooks, state, CSS and location utilities |
| [backend](backend) | Supabase client and order and messaging RPC calls |
| [database](database) | Base schema, ordered migrations and manual maintenance scripts |
| [tests](tests) | Location and pharmacy ranking tests |
| [examples/expo-starter](examples/expo-starter) | Archived Expo sample files, excluded from the active app |

## Run locally

Use Node.js 22.19 or newer. Run commands from the repository root. Keep the existing .env if present. For a fresh checkout, copy .env.example to .env and enter the project's Supabase URL and public anon key.

~~~sh
npm ci
npm start
~~~

Use npm run web for the browser or npx expo start --go --lan for Expo Go. Restart Metro with npx expo start --clear after a router configuration change.

## Development

- Run npm run typecheck and npm test before pushing.
- app.json configures frontend/app as the router root. tsconfig.json maps @/* to frontend/* and @backend/* to backend/*.
- The backend modules run inside the Expo client. Only use public credentials there. Supabase enforces permissions and order transitions on the server. Some screens also call Supabase tables and Storage directly.
- Keep local secrets, database exports and generated builds out of Git. Use database/backups or database/exports for local dumps.

See [database setup and maintenance](database/README.md) before running SQL. Moving files does not require any SQL changes.

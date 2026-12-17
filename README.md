# Ledger — trading journal

A minimal trading journal that measures everything in **R** (multiples of risk).
Log trades, attach chart screenshots, tag setups, and see win rate, profit factor,
drawdown and an equity curve — overall and per setup.

**Live demo:** _add your Vercel URL here_ · try it without an account via **Explore the demo**.

<!-- Add a screenshot: docs/overview.png -->

## Features

- **Google sign-in** (Supabase Auth). Each account sees only its own trades — enforced in the database with Row Level Security, not just in the UI.
- **Journal** — symbol, open/close dates, long/short, result (take / loss / breakeven / missed), planned R, realised R, move type, setup tags, notes.
- **Screenshots** — drag & drop, file picker, or paste straight from the clipboard (Ctrl+V). Stored in a private Supabase Storage bucket, served via short-lived signed URLs.
- **Statistics** — net R, win rate, profit factor, max drawdown, streaks, equity curve with underwater drawdown, monthly results, and breakdowns by setup / move type / direction / symbol. Missed trades get their own panel: R left on the table and what the result would have been.
- **Filters** — date range, symbol, direction; applied to both the journal and the statistics.
- **Notion import** — pick a Notion "Markdown & CSV" export (.zip or folder): table rows, screenshots and page text of every trade come across.
- **CSV import / export** — import understands Notion-style headers (`Direct`, `Potential`, `RR`, `Select`, dates like `September 1, 2026`…).
- **Demo mode** — a seeded sample journal stored in the visitor's own browser (IndexedDB). No account, nothing sent to a server.
- Dark / light theme, English / Russian, keyboard shortcuts (`N` new trade, `Ctrl+Enter` save, `Esc` close).

## Stack

| | |
|---|---|
| UI | React 19, TypeScript, Vite, Tailwind CSS v4 |
| Charts | Recharts |
| Backend | Supabase — Postgres, Auth (Google OAuth), Storage |
| Hosting | Vercel (static SPA, free tier) |

```
src/
  lib/
    types.ts      domain model
    repo.ts       Repo interface + Supabase and IndexedDB (demo) implementations
    stats.ts      pure statistics: summary, equity curve, monthly, group-by
    csv.ts        import (tolerant header mapping) / export
    notion.ts     Notion export reader (.zip or folder, with screenshots)
    i18n.ts       EN / RU dictionary
  state.tsx       prefs, auth and journal contexts
  pages/          Landing, Overview (stats), Journal (table)
  components/     TradeDrawer, charts, Dropdown, Confirm, TagInput, Lightbox, UI primitives
supabase/schema.sql   table, RLS policies, storage bucket + policies
```

The UI talks only to the `Repo` interface, so the cloud and demo back-ends are interchangeable.

## Run locally

```bash
npm install
npm run dev
```

Without a `.env` file the app runs in demo-only mode. To enable Google sign-in, set up Supabase below and copy `.env.example` to `.env`.

## Set up Supabase (free)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query** → paste [`supabase/schema.sql`](supabase/schema.sql) → **Run**. This creates the `trades` table, RLS policies and the private `screenshots` bucket.
3. **Google OAuth client** — in [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - configure the OAuth consent screen (External, publish it so anyone can sign in);
   - **Create credentials → OAuth client ID → Web application**;
   - *Authorized redirect URI*: `https://<your-project-ref>.supabase.co/auth/v1/callback`.
4. In Supabase: **Authentication → Sign In / Providers → Google** → enable, paste the client ID and secret.
5. **Authentication → URL Configuration**:
   - *Site URL*: your production URL, e.g. `https://ledger-yourname.vercel.app`
   - *Redirect URLs*: `https://ledger-yourname.vercel.app/**` and `http://localhost:5173/**`
6. **Project Settings → API**: copy the *Project URL* and the *anon public* key into `.env`:

```
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

The anon key is meant to be public; data is protected by RLS.

## Deploy (Vercel, free)

1. Push this repository to GitHub.
2. [vercel.com](https://vercel.com) → **Add New → Project** → import the repo (framework: Vite is detected).
3. Add the environment variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (and optionally `VITE_REPO_URL`).
4. Deploy. `vercel.json` rewrites all routes to `index.html` for client-side routing.
5. Put the final URL into Supabase *Site URL* / *Redirect URLs* (step 5 above).

Every push to `main` redeploys automatically.

## How the numbers are computed

- **R** — realised result divided by initial risk; a full stop is `−1R`.
- **Win rate** — winners ÷ closed trades (take, loss, breakeven). Missed trades are excluded.
- **Profit factor** — gross winning R ÷ gross losing R.
- **Max drawdown** — largest peak-to-trough fall of cumulative R.
- **Capture ratio** — realised R of winners ÷ their planned R.

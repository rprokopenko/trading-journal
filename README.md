# Ledger

A trading journal I built for my own trading. Every trade is logged in R (multiples of the risk taken), so results are comparable regardless of position size.

**Live demo: [trading-journal-phi-six.vercel.app](https://trading-journal-phi-six.vercel.app)** · No account needed. Click *Explore the demo*; sample data stays in your browser.

![Overview](docs/overview.png)

![Journal](docs/journal.png)

## What it does

- Sign in with Google. Each user sees only their own trades. The demo is open to everyone; keeping a journal needs access [given by the owner](docs/access.md).
- Keep several strategies apart. The switcher in the header limits every page to one strategy, or shows them all together.
- Log trades with dates, result, planned and realised R, an optional direction, setup tags, notes and chart screenshots (paste with Ctrl+V).
- Filter every page by period, symbol, direction and tags (e.g. untick "Mistake" to see results without mistakes).
- Overview: equity curve with drawdown, results by month, win rate (breakevens excluded), and a breakdown by setup, move type, direction and symbol.
- P&L calendar by day and week.
- Backtesting in its own section with its own strategies and trades: the same journal and statistics, plus a side-by-side comparison by year, month, weekday, symbol, setup, move type, direction or strategy.
- Missed trades are tracked separately to show how much R was left on the table; trades tagged as mistakes get their own panel with what they cost, and both are marked in the calendar.
- Import from a Notion export or CSV, and export to CSV.
- Full backup to a single .zip with trades, strategies and screenshots; restoring it skips trades that are already there.
- Works on phones; dark and light theme; English and Russian.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · Recharts · Supabase (Postgres, Auth, Storage) · Vercel

## Implementation notes

- **Data isolation in the database.** Postgres Row Level Security limits each user to their own rows, so the frontend never filters by user.
- **Private screenshots.** Images live in a private Storage bucket under the user's folder and are shown through short-lived signed URLs.
- **One interface, two backends.** The UI talks to a small `Repo` interface. One implementation uses Supabase; the other uses IndexedDB for the demo, so the demo works with no server at all.
- **Statistics are plain functions.** `src/lib/stats.ts` has no React or I/O, which keeps the numbers easy to check and test.
- **Notion import.** `src/lib/notion.ts` reads a Notion "Markdown & CSV" export (zip or folder), matches each table row to its page and uploads that page's images to the trade.
- **Screenshots are compressed in the browser.** Before upload, images are scaled to at most 2560 px and re-encoded as WebP, often several times smaller; the original is kept if that doesn't help.
- **Bulk work in batches.** Imports insert 200 rows per request and upload screenshots a few at a time, so a large Notion export doesn't flood the API.
- **Access enforced by Postgres.** Writing requires an active access record, checked by the RLS policies, so hiding buttons is not what protects it. When access ends the journal turns read-only: people keep their data and can export it.
- **Limits enforced by Postgres.** Check constraints cap field lengths, and triggers cap trades, strategies and stored files per user, so a script holding a valid session can't fill the database.
- **Strict security headers.** `vercel.json` sets a Content Security Policy that allows scripts only from the site itself and network requests only to its Supabase project, plus HSTS and frame blocking.
- **The demo stays current.** Sample trades are generated once and shifted forward by whole weeks, so the latest ones are always recent and fall on the same weekdays.
- **Kept awake.** A scheduled GitHub Action pings the database every three days so the free Supabase project isn't paused for inactivity.
- **Motion with restraint.** Short entrance animations and counting numbers, all turned off when the system asks for reduced motion.
- **No browser defaults.** Dialogs, dropdowns and date pickers are custom components with keyboard support.

## Run locally

```bash
npm install
npm run dev
```

Without a `.env` file the app runs in demo mode. To connect Supabase and Google sign-in, see [docs/deploy.md](docs/deploy.md).

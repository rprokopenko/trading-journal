# Ledger

A trading journal I built for my own trading. Every trade is logged in R (multiples of the risk taken), so results are comparable regardless of position size.

**Live demo: [trading-journal-phi-six.vercel.app](https://trading-journal-phi-six.vercel.app)** · No account needed. Click *Explore the demo*; sample data stays in your browser.

![Overview](docs/overview.png)

![Journal](docs/journal.png)

## What it does

- Sign in with Google. Each user sees only their own trades.
- Log trades with dates, direction, result, planned and realised R, setup tags, notes and chart screenshots (paste with Ctrl+V).
- Overview: equity curve with drawdown, results by month, win rate, and a breakdown by setup, move type, direction and symbol.
- P&L calendar by day and week.
- Missed trades are tracked separately to show how much R was left on the table.
- Import from a Notion export or CSV, and export to CSV.
- Works on phones; dark and light theme; English and Russian.

## Stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · Recharts · Supabase (Postgres, Auth, Storage) · Vercel

## Implementation notes

- **Data isolation in the database.** Postgres Row Level Security limits each user to their own rows, so the frontend never filters by user.
- **Private screenshots.** Images live in a private Storage bucket under the user's folder and are shown through short-lived signed URLs.
- **One interface, two backends.** The UI talks to a small `Repo` interface. One implementation uses Supabase; the other uses IndexedDB for the demo, so the demo works with no server at all.
- **Statistics are plain functions.** `src/lib/stats.ts` has no React or I/O, which keeps the numbers easy to check and test.
- **Notion import.** `src/lib/notion.ts` reads a Notion "Markdown & CSV" export (zip or folder), matches each table row to its page and uploads that page's images to the trade.
- **No browser defaults.** Dialogs, dropdowns and date pickers are custom components with keyboard support.

## Run locally

```bash
npm install
npm run dev
```

Without a `.env` file the app runs in demo mode. To connect Supabase and Google sign-in, see [docs/deploy.md](docs/deploy.md).

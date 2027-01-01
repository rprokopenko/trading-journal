# Ledger

A trading journal I built because I needed one. I trade, I used to keep my trades in Notion, and it couldn't answer the questions I cared about: which setups actually make money, what my mistakes cost me, and whether a strategy holds up from one year to the next.

Ledger answers them. I use it for my own trading.

**[Try the live demo](https://trading-journal-phi-six.vercel.app)**. Click *Explore the demo*: no account needed, and the sample data never leaves your browser.

![Overview: key numbers, the result without mistakes, equity curve](docs/overview.png)

## What you can do with it

**Log a trade in seconds.** Dates, result, setup tags, notes, and chart screenshots pasted straight from the clipboard. Everything is measured in R, the amount risked on a trade: +2R means you made twice what you risked. That makes a small trade and a big one comparable.

**See what works.** Equity curve, drawdown, win rate and monthly results, broken down by setup, direction and symbol. Filter by period, symbol or tag, and the whole page follows.

**See what mistakes cost.** Tag a trade as a mistake, or log one you missed, and the overview shows where you would be without the mistakes and with the missed trades taken to target.

**Backtest separately.** Backtests have their own strategies and trades, so they never mix with real results. Compare them side by side by year, month, weekday, setup and more.

![Backtesting: years compared side by side](docs/backtest.png)

| Journal | Calendar |
| --- | --- |
| ![Journal](docs/journal.png) | ![Calendar](docs/calendar.png) |

There is also import from Notion and CSV, a one-file backup with screenshots included, a phone layout, light and dark themes, and English and Russian.

## Built with

React 19, TypeScript, Vite, Tailwind CSS and Recharts on the front end. Supabase (Postgres, Google sign-in, file storage) on the back end. Hosted on Vercel, which deploys every push to `main`.

## Decisions worth a look

**The database guards the data, not the interface.** Postgres row-level security decides who can read and write each row. Hiding a button protects nothing if someone calls the API directly, so ownership, access and usage limits are all checked in [`schema.sql`](supabase/schema.sql).

**The demo is the real app.** The interface talks to one small [`Repo`](src/lib/repo.ts) contract with two implementations: Supabase for accounts, and the browser's IndexedDB for the demo. The screens are the same code in both, and the demo needs no server.

**The maths stands on its own.** Win rate, drawdown, streaks and the rest are plain functions in [`stats.ts`](src/lib/stats.ts), with no React and no network calls. That makes a number easy to check when it looks wrong.

**Screenshots stay small and private.** Images are scaled down and converted to WebP in the browser before upload. They live in a private bucket and open through links that expire.

**Moving from Notion had to be painless.** [`notion.ts`](src/lib/notion.ts) reads a Notion export as is, matches each table row to its page, and brings the screenshots along.

**Losing access doesn't mean losing data.** Accounts are by invitation. If access ends, the journal becomes read-only, and its owner can still view, export or delete everything.

The site also runs under a strict Content Security Policy, and animations switch off for people who ask their system for less motion.

## Run it yourself

```bash
npm install
npm run dev
```

With no configuration it starts in demo mode. To connect your own Supabase project and Google sign-in, follow [docs/deploy.md](docs/deploy.md). Inviting people is covered in [docs/access.md](docs/access.md).

## Finding your way around

```
src/pages        one file per screen
src/components   shared UI: trade form, charts, date pickers, dropdowns
src/lib          statistics, import and export, backups, data access
src/state.tsx    sign-in, access, filters and the open strategy
supabase         database schema, security rules and limits
```

## Next up

- Automated tests, starting with the statistics and the Notion import.
- A side-by-side view of real trading and the backtest of the same strategy.

# Setup and deploy

## Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run [`supabase/schema.sql`](../supabase/schema.sql). It creates the `strategies` and `trades` tables, RLS policies, per-user limits and the private `screenshots` bucket. The script is safe to run again after an update.
3. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - set up the OAuth consent screen (External) and publish it;
   - create an **OAuth client ID** of type *Web application*;
   - add the redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
4. In Supabase, go to **Authentication → Sign In / Providers → Google**. Enable it and paste the client ID and secret.
5. In **Authentication → URL Configuration**:
   - *Site URL*: the production URL;
   - *Redirect URLs*: `<production URL>/**` and `http://localhost:5173/**`.
6. Copy the project URL and the anon key from **Project Settings → API** into `.env` (see `.env.example`):

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

The anon key is public by design; RLS protects the data.

## Vercel

1. Import the GitHub repository at [vercel.com](https://vercel.com). Vite is detected automatically.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables, then deploy.
3. Add the Vercel URL to the Supabase *Site URL* and *Redirect URLs* (step 5 above).

`vercel.json` sends every route to `index.html` and sets the security headers. Each push to `main` deploys again.

## Keep-alive

Free Supabase projects pause after a week without activity. [`.github/workflows/keep-alive.yml`](../.github/workflows/keep-alive.yml) calls the `ping()` function every three days. In the GitHub repository, open **Settings → Secrets and variables → Actions** and add:

- `SUPABASE_URL`: the project URL;
- `SUPABASE_PUBLISHABLE_KEY`: the same public key as `VITE_SUPABASE_ANON_KEY`.

Run the workflow once by hand from the **Actions** tab to check it.

# Giving access

Anyone can sign in and try the demo. Keeping a journal needs access, which the owner gives by hand. The database enforces it (see "Access" in [`supabase/schema.sql`](../supabase/schema.sql)); the site only shows the result.

Run these in Supabase → **SQL Editor**:

```sql
-- who has signed in, and who has access
select * from public.access_list();

-- 30 days, a year, or no end date
select public.grant_access('someone@example.com', 30);
select public.grant_access('someone@example.com', 365);
select public.grant_access('someone@example.com');

-- end it now
select public.revoke_access('someone@example.com');
```

- The person has to sign in on the site once before access can be given, and use the same Google email.
- Granting again adds days to what is left.
- When access ends, the journal stays readable and can be exported or deleted; adding and editing stop.
- Accounts that already had trades when this was introduced keep access without an end date.

Prices and the contact link are in [`src/lib/offer.ts`](../src/lib/offer.ts).

# Badminton ERP Pro (Next.js + Tailwind + Supabase)

Queue, matchmaking, court management, web push, and analytics system built on Next.js and Supabase (PostgreSQL), designed for 70-100 concurrent players.

## Environment Variables

Create `.env.local` (never commit secrets or database passwords to git) with:

```env
# Supabase (supports both legacy anon/service_role and new publishable/secret keys)
NEXT_PUBLIC_SUPABASE_URL=https://<your-project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key> # or NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SECRET_KEY=<your-secret-key>                       # or SUPABASE_SERVICE_ROLE_KEY

# Admin Authentication
ADMIN_PIN=<strong-admin-pin>
ADMIN_SESSION_SECRET=<random-32+-char-hmac-secret>

# Web Push (VAPID)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<your-vapid-public-key>
VAPID_PRIVATE_KEY=<your-vapid-private-key>

# Optional
NEXT_PUBLIC_BASE_URL=http://localhost:3000
NEXT_PUBLIC_AUTO_REFRESH_MS=30000
```

## Database Setup & Upgrade (`supabase/schema.sql`)

`supabase/schema.sql` is **idempotent** and safe to run on both a fresh Supabase project and an existing database with live data.

1. Open your Supabase Dashboard -> **SQL Editor**.
2. Paste the full contents of `supabase/schema.sql` and click **Run**.
3. The script will automatically:
   - Create or upgrade all tables (`player_registry`, `pending_queue`, `player_queue`, `active_courts`, `active_court_players`, `manual_previews`, `match_logs`, `push_subscriptions`, `system_config`) and `guest_id_seq`.
   - Convert legacy integer `skill` columns to `numeric(3,1)`, add `player_queue.is_paused`, backfill `push_subscriptions.player_id`, and add an identity primary key to `match_logs`.
   - Create secondary indexes for hot queries.
   - Enable Row Level Security (RLS) on all tables (read-only `anon` access for the 5 public state tables; writes and sensitive tables restricted to `service_role`).
   - Configure the `supabase_realtime` publication to stream only the 5 state tables (`active_courts`, `player_queue`, `pending_queue`, `manual_previews`, `system_config`).
   - Install atomic PostgreSQL RPCs (`rpc_checkin`, `rpc_approve_players`, `rpc_start_match`, `rpc_finish_match`, `rpc_reorder_queue`, `rpc_reset_day`, `rpc_analytics_summary`) restricted to `service_role`.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

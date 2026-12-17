# Renewly

**Subscriptions under control.** Track every recurring payment, get reminded before renewals and free-trial conversions, and see what you really spend each month and year.

This is the Generation 1 app ("Renewly Tracker"): an Expo / React Native app for iOS, Android and web. It works fully offline on the device. Signing in with an email code turns on cloud sync through Supabase (optional).

## Run it

```bash
npm install
npx expo start
```

Then press `i` for the iOS simulator, `a` for Android, or `w` for web, or scan the QR code with Expo Go.

```bash
npm test           # unit tests (billing maths, money, insights, reminders, .ics export, sync engine, Pro purchases)
npm run test:db    # migrations, Row Level Security and free-plan-limit tests on a throwaway local Postgres (needs Postgres installed; not as root)
(cd supabase/functions && deno test _shared/)   # Edge Function tests (needs Deno)
npm run typecheck
npm run lint
```

## What's in this build

| Area | Status |
| --- | --- |
| Onboarding: currency → pick services → prices and dates → reminders | ✅ |
| Five tabs: Home, Subs, Calendar, Insights, Profile | ✅ |
| Add from a 34-service catalog, or create a custom subscription | ✅ |
| Weekly, monthly, 3-month, 6-month, annual and custom (every N days/weeks/months/years) cycles | ✅ |
| Active, paused and cancelled states; payment and price history | ✅ |
| Free-trial tracking with countdown and warnings | ✅ |
| Local renewal reminders (7, 3 or 1 day before, or on the day), rebuilt on every change | ✅ (iOS/Android) |
| Month calendar, 8-week schedule, `.ics` calendar export | ✅ |
| Insights: monthly/yearly totals, 6-month charge projection, categories, most expensive, rule-based suggestions | ✅ |
| Cancellation assistant: official links where known, "requested" and "cancelled" tracking | ✅ |
| Free plan limit (5), Pro paywall and subscriptions through the App Store and Google Play | ✅ (needs RevenueCat: see below) |
| JSON backup export/import, delete all data | ✅ |
| Email-code sign-in, cloud sync across devices, sign out, delete account | ✅ (needs a Supabase project: see below) |
| Light and dark mode, dynamic type limits, screen-reader labels | ✅ |

### Not built yet

- **Apple and Google sign-in.** Email codes work everywhere today, including Expo Go. Apple and Google need native builds and provider setup.
- **Server-side reminders** (Supabase scheduled jobs + push). Reminders are local notifications only.
- **Receipt/OCR import, AI insights, family sharing, currency conversion.** Totals in other currencies are listed separately, never converted with made-up rates.

## Cloud sync (Supabase)

Without configuration the app runs local-only and hides sign-in. To turn sync on:

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the schema: with the Supabase CLI, `supabase link` then `supabase db push`. Or open **SQL Editor** and run each file in `supabase/migrations/`, oldest first.
3. **Authentication → Email Templates → Magic Link**: add the code to the email, e.g. `Your Renewly code is {{ .Token }}`. The app signs in with this 6-digit code, so it needs no deep links. Without this step, users get a link and no code.
4. Copy `.env.example` to `.env` and fill in **Project URL** and the **anon/publishable key** from Project Settings → API. Restart `npx expo start`.

For production, set up a custom SMTP provider under Authentication → SMTP: Supabase's built-in email is rate-limited and meant for testing.

### How sync works

- **Local-first.** Every change is saved on the device straight away and queued. Sync runs about 1.5 s after a change, when the app returns to the foreground, every 5 minutes, and from Profile → Sync now. Offline edits upload later.
- **Conflicts: the latest edit wins**, per subscription, based on when the user made the edit. The database enforces this too (`keep_newest` trigger), so an out-of-date device can't overwrite newer data.
- **Deletes** are recorded as tombstones (`deleted_at`) so they reach your other devices, and a deleted subscription can't come back from a stale device.
- **Pulls are incremental**, using a server-side change cursor (`server_updated_at`, then `id`), so device clocks never cause skipped rows.
- **First sign-in** uploads what's on the device and downloads what's in the account (merged, nothing overwritten). Signing in on a new device restores everything and skips onboarding.
- **Sign out** uploads pending changes first, then removes the data from the device. **Delete account** removes the account and all synced data from the server.
- **Synced:** subscriptions (with price and payment history), currency, name, default reminders, reminder time. **Per device:** notification permission. Pro isn't synced by Renewly: it comes from RevenueCat, which links purchases to the account (see below).

### Security

Row Level Security is on for every table: users can only read and write their own rows, can't transfer ownership, and can't hard-delete. Users can't write their own Pro entitlement. `supabase/tests/rls_test.sql` and `supabase/tests/pro_limit_test.sql` check this, along with the conflict rules, the free plan limit and account deletion, against real Postgres in CI.

## Pro subscriptions (RevenueCat)

Pro is sold as an auto-renewing subscription, yearly ($19.99) or monthly ($2.99), through the App Store and Google Play, managed by [RevenueCat](https://www.revenuecat.com). Without a RevenueCat key, release builds say Pro is available in the iPhone and Android apps; development builds show a "Preview Pro" button that unlocks Pro locally.

**Setup**

1. In App Store Connect and Google Play Console, create two auto-renewable subscriptions in one subscription group, e.g. `renewly_pro_yearly` ($19.99) and `renewly_pro_monthly` ($2.99). An introductory free trial is optional: the paywall shows it ("Start 1-week free trial") only to users who are still eligible.
2. In RevenueCat, create a project with an iOS and an Android app and connect them to the stores (App Store Connect API key with in-app purchase access; Google Play service account).
3. Create an **entitlement** with the identifier `pro` and attach both products.
4. Make the **current offering** contain the yearly product as the **Annual** package and the monthly product as the **Monthly** package. Prices on the paywall come from the store, localized, so they always match what the user pays.
5. Put the public SDK keys in `.env`: `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (`appl_…`) and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (`goog_…`).
6. Set `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL`. Apple requires links to both on the paywall, and they are shown only when set.

Real purchases need a native build, because Expo Go doesn't include RevenueCat's native code: `npx expo run:ios`, `npx expo run:android`, or an EAS development build. To try the flow in Expo Go or on web, set `EXPO_PUBLIC_REVENUECAT_TEST_KEY` to your RevenueCat **Test Store** key (`test_…`): purchases are simulated, nobody is charged, and the paywall says so.

**How it works**

- **The store is the source of truth.** The app reads the `pro` entitlement from RevenueCat and caches it on the device, so the free-plan limit still works offline and at launch. Renewals, cancellations, refunds and billing problems reach the app through RevenueCat's customer info updates.
- **Pro follows the Renewly account.** When the user signs in, RevenueCat's user becomes their Supabase user id, so a purchase made on one device unlocks Pro on their other devices. A purchase made before signing in normally carries over to the account on sign-in; if it doesn't, "Restore purchases" moves it, following the project's *transfer behavior* setting in RevenueCat. Signing out returns RevenueCat to an anonymous user.
- **Restore purchases** is on the paywall and in Profile, for reinstalls and new devices without an account.
- **Manage subscription** opens the store's subscription settings. Deleting a Renewly account doesn't cancel a store subscription, and the confirmation says so.
- **Errors**: cancelling a purchase shows nothing. A pending payment (e.g. Ask to Buy), a network problem, or a product already owned each get a specific message.

### The free plan limit on the server

With cloud sync on, the database enforces the free plan's 5 active subscriptions too, so a modified or out-of-date app can't store more. It needs two Edge Functions that tell Supabase who has Pro.

**Setup** (Supabase CLI, after `supabase link`):

1. Apply the migrations: `supabase db push` (adds `supabase/migrations/20261217000000_pro_limit.sql`).
2. Set the function secrets. The RevenueCat **secret** API key (`sk_…`, from Project settings → API keys) never goes in the app. The webhook secret is any long random string you choose:
   ```bash
   supabase secrets set REVENUECAT_SECRET_KEY=sk_... REVENUECAT_WEBHOOK_SECRET=$(openssl rand -hex 32)
   ```
3. Deploy the functions. The webhook is called by RevenueCat, which has no Supabase token, so it checks the webhook secret instead:
   ```bash
   supabase functions deploy revenuecat-webhook --no-verify-jwt
   supabase functions deploy refresh-entitlement
   ```
4. In RevenueCat → Integrations → Webhooks, add `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook` with the **Authorization header** `Bearer <your webhook secret>`.

**How it works**

- `entitlements` holds each user's `pro` entitlement as RevenueCat reports it. Only the functions can write it (with the service role); users can read their own row and nothing else.
- **The webhook** fires on purchases, renewals, cancellations, refunds, expirations and transfers. Events can come late, twice or out of order, so it uses the event only to find the users, then re-reads their current state from RevenueCat's API. If that fails it answers 500, and RevenueCat retries.
- **`refresh-entitlement`** lets the signed-in app ask for the same re-read straight after a purchase, so the server knows about Pro before the webhook arrives. The app also calls it at launch, which repairs a webhook that never arrived.
- **The limit** (`subscriptions_free_limit` trigger) only blocks writes that add an active or paused subscription: a new one, or reactivating a cancelled one. Edits, pauses, cancellations and deletions always go through, so someone whose Pro has lapsed keeps full use of the subscriptions they have. Expiry is checked against the clock, with the store's billing grace period honoured, so Pro lapses on time even if a webhook is lost.
- **In the app**: if the server refuses a subscription, everything else still syncs. The refused ones stay on the device, queued, and Profile says how many aren't backed up and why. They upload as soon as the account has Pro or a slot is freed. Signing out is blocked while any are waiting, since it would delete them.

## How the money and dates work

These rules are tested in `src/lib/*.test.ts`:

- **Amounts are integer minor units** (cents) with their ISO currency, parsed from text without floats (`"0.29"` → `29`). Different currencies are never added together.
- **Billing dates are calendar dates** (`YYYY-MM-DD`), not timestamps, so time zones and daylight saving can't move a renewal. Reminders are scheduled at a local hour on that date.
- **Month-end anchoring:** a plan billed on the 31st renews on 28 Feb, then 31 Mar (it does not drift to the 28th). Plans billed on 29 Feb fall on 28 Feb in non-leap years.
- **Normalised costs** use 365.2425 days a year. A $10/week plan is $43.48/month, not $40.
- **Past renewals roll forward** when the app opens and are recorded as *expected* charges. Paused or cancelled plans that are reactivated skip missed dates without recording charges.
- **Reminders** are capped at 60, under iOS's limit of 64 pending notifications, soonest first.

## Project structure

```
src/
  app/                 Expo Router routes
    (tabs)/            index (Home), subscriptions, calendar, insights, profile
    subscription/      edit (add/edit modal, with catalog picker), [id] (detail)
    onboarding.tsx     first-run flow (guarded by Stack.Protected), incl. "I already have an account"
    account.tsx        email-code sign-in
    pro.tsx            paywall and Pro status
  components/          theme tokens, UI kit, MonthGrid, DateField, SubscriptionRow
  data/                service catalog, categories
  lib/                 money, dates, billing, analytics/insights, reminders, notifications, ics
  pro/                 RevenueCat provider, plans and entitlement logic (tested)
  state/store.tsx      React context + AsyncStorage persistence, change tracking, auto-sync
  sync/                sync engine (pure, tested), Supabase client and row mapping
supabase/
  migrations/          database schema with Row Level Security, free plan limit
  functions/           Edge Functions (Deno): RevenueCat webhook, refresh-entitlement
  tests/               RLS, conflict-rule and limit tests (plain Postgres, no Docker)
```

## Next steps

1. Server-side reminder job (Supabase scheduled function + push) as a second layer next to local notifications.
2. Sign in with Apple and Google.
3. Receipt import with OCR and a user-confirmation step.

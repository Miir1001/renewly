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
npm test           # unit tests (billing maths, money, insights, reminders, .ics export, sync engine)
npm run test:db    # migrations + Row Level Security tests on a throwaway local Postgres (needs Postgres installed; not as root)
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
| Free plan limit (5) and Pro paywall screen | ✅ (no real purchases yet: see below) |
| JSON backup export/import, delete all data | ✅ |
| Email-code sign-in, cloud sync across devices, sign out, delete account | ✅ (needs a Supabase project: see below) |
| Light and dark mode, dynamic type limits, screen-reader labels | ✅ |

### Not built yet

- **Apple and Google sign-in.** Email codes work everywhere today, including Expo Go. Apple and Google need native builds and provider setup.
- **Purchases** (RevenueCat with server-side validation). The paywall's "Preview Pro" button only flips a local flag, for testing.
- **Server-side reminders** (Supabase scheduled jobs + push). Reminders are local notifications only.
- **Receipt/OCR import, AI insights, family sharing, currency conversion.** Totals in other currencies are listed separately, never converted with made-up rates.

## Cloud sync (Supabase)

Without configuration the app runs local-only and hides sign-in. To turn sync on:

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the schema: open **SQL Editor**, paste `supabase/migrations/20261216000000_init.sql`, and run it. (Or, with the Supabase CLI: `supabase link` then `supabase db push`.)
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
- **Synced:** subscriptions (with price and payment history), currency, name, default reminders, reminder time. **Per device:** notification permission, the Pro preview flag (real entitlements will come from RevenueCat).

### Security

Row Level Security is on for every table: users can only read and write their own rows, can't transfer ownership, and can't hard-delete. `supabase/tests/rls_test.sql` checks this, along with the conflict rules and account deletion, against real Postgres in CI.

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
    pro.tsx            paywall
  components/          theme tokens, UI kit, MonthGrid, DateField, SubscriptionRow
  data/                service catalog, categories
  lib/                 money, dates, billing, analytics/insights, reminders, notifications, ics
  state/store.tsx      React context + AsyncStorage persistence, change tracking, auto-sync
  sync/                sync engine (pure, tested), Supabase client and row mapping
supabase/
  migrations/          database schema with Row Level Security
  tests/               RLS and conflict-rule tests (plain Postgres, no Docker)
```

## Next steps

1. RevenueCat entitlements in place of the local `pro` flag.
2. Server-side reminder job (Supabase scheduled function + push) as a second layer next to local notifications.
3. Sign in with Apple and Google.
4. Receipt import with OCR and a user-confirmation step.

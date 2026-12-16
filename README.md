# Renewly

**Subscriptions under control.** Track every recurring payment, get reminded before renewals and free-trial conversions, and see what you really spend each month and year.

This is the Generation 1 app ("Renewly Tracker"): an Expo / React Native app for iOS, Android and web. Data stays on the device. There is no account and no backend yet.

## Run it

```bash
npm install
npx expo start
```

Then press `i` for the iOS simulator, `a` for Android, or `w` for web, or scan the QR code with Expo Go.

```bash
npm test           # unit tests (billing maths, money, insights, reminders, .ics export)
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
| Light and dark mode, dynamic type limits, screen-reader labels | ✅ |

### Not built yet

- **Accounts and cloud sync** (Supabase Auth and Postgres with Row Level Security). Everything is in AsyncStorage on the device.
- **Purchases** (RevenueCat with server-side validation). The paywall's "Preview Pro" button only flips a local flag, for testing.
- **Server-side reminders** (Supabase scheduled jobs + push). Reminders are local notifications only.
- **Receipt/OCR import, AI insights, family sharing, currency conversion.** Totals in other currencies are listed separately, never converted with made-up rates.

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
    onboarding.tsx     first-run flow (guarded by Stack.Protected)
    pro.tsx            paywall
  components/          theme tokens, UI kit, MonthGrid, DateField, SubscriptionRow
  data/                service catalog, categories
  lib/                 money, dates, billing, analytics/insights, reminders, notifications, ics
  state/store.tsx      React context + AsyncStorage persistence
```

## Next steps

1. Supabase: schema from the concept doc (profiles, subscriptions, payment_history, price_history, reminders…), RLS on every table, sign in with Apple/Google, sync.
2. RevenueCat entitlements in place of the local `pro` flag.
3. Server-side reminder job as a second layer next to local notifications.
4. Receipt import with OCR and a user-confirmation step.

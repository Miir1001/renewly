# Renewly

**Subscriptions under control.** Track every recurring payment, get reminded before renewals and free-trial conversions, and see what you really spend each month and year.

This is the Generation 1 app ("Renewly Tracker"): an Expo / React Native app for iOS, Android and web. It works fully offline on the device. Signing in with an email code turns on cloud sync through Supabase (optional).

## Try it on your iPhone for free

Without the paid Apple Developer Program, a Mac can install Renewly on your own iPhone with a free Apple ID:

1. Install **Xcode** from the Mac App Store, open it once, and add your Apple ID in Xcode → Settings → Accounts.
2. On the iPhone, turn on Settings → Privacy & Security → **Developer Mode** (it restarts), then connect it to the Mac with a cable and tap **Trust**.
3. In the project folder:
   ```bash
   npm install
   RENEWLY_APP_ID=com.yourname.renewly npm run ios:free
   ```
   Pick your iPhone when asked. If Xcode says signing needs a team, open `ios/Renewly.xcworkspace`, select the Renewly target → Signing & Capabilities → Team → your name (Personal Team), and run the command again.
4. On the iPhone, open Settings → General → VPN & Device Management → your Apple ID → **Trust**, then open Renewly.

`react-native-purchases` is pinned to 11.1.1: newer releases need a `PurchasesHybridCommon` pod that was never published to CocoaPods (its index stops at 20.16.0), so `pod install` fails with them.

`npm run ios:free` sets `RENEWLY_FREE_SIGNING=1`, which leaves out what a free Apple ID can't sign: Sign in with Apple (the button is hidden; email sign-in still works) and push notifications (reminders still work: they're local). It's a Release build, so it runs without the Mac. Apple's limits for free signing: the app stops opening after **7 days** (run the command again to renew it), and up to 3 such apps per device. In-app purchases can't be tested this way.

## Releasing to the App Store

[`docs/app-store.md`](docs/app-store.md) has the whole checklist: the Apple account steps, build and upload commands, the listing text, App Privacy answers, review notes and screenshots. The Supabase project URL and public key for builds are in `eas.json`; secrets never are.

Crash reports go to Sentry once `EXPO_PUBLIC_SENTRY_DSN` is set (`src/lib/crash.ts`): errors only, no account, email or subscription data, and URLs lose their query strings. They're off in development and on the web.

The Privacy Policy and Terms of Use are built into the app (Settings and the paywall link to them) and published as web pages with `SUPPORT_EMAIL=you@example.com node scripts/build-legal.mjs`, from the same text in `src/legal/content.json`. Set `EXPO_PUBLIC_PRIVACY_URL` and `EXPO_PUBLIC_TERMS_URL` to the hosted pages to open those instead.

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

## Run it on your iPhone (with real purchases)

Expo Go can't make purchases or use Google sign-in, so build a **development build** in Expo's cloud with [EAS](https://docs.expo.dev/develop/development-builds/introduction/). No Xcode needed. You need an Apple Developer account and the App Store / RevenueCat setup in "Pro subscriptions" below.

1. Install the CLI and sign in to (or create) a free Expo account:
   ```bash
   npm install -g eas-cli
   eas login
   eas init            # links the project, writes its id into app.json
   ```
2. If `app.renewly` isn't your bundle id, pick one you registered in Apple Developer (e.g. `com.yourname.renewly`) and set it for every build:
   ```bash
   eas env:set --name RENEWLY_APP_ID --value com.yourname.renewly --environment development --environment preview --environment production --visibility plaintext
   ```
   Use the same id everywhere this README says `app.renewly` (Sign in with Apple, Google client ids, App Store Connect, RevenueCat).
3. `.env` isn't uploaded to EAS (it's in `.gitignore`), so copy its values there:
   ```bash
   eas env:push --environment development --path .env
   ```
4. Register your iPhone and build:
   ```bash
   eas device:create          # open the link on your iPhone to add it
   npm run build:ios:dev      # EAS asks for your Apple account and makes the certificates
   ```
   Install the build from the link EAS prints, turn on **Developer Mode** on the iPhone (Settings → Privacy & Security), then run `npx expo start` and open the project from the Renewly dev app.
5. Buy Pro with a **Sandbox** tester (App Store Connect → Users and Access → Sandbox → Testers; on the iPhone: Settings → Developer → Sandbox Apple Account). Nothing is charged, and a monthly plan renews every few minutes, so you can watch renewals, cancellation and expiry.

For the App Store: `npm run build:ios`, then `npm run submit:ios`. The production environment on EAS needs the same variables (`eas env:push --environment production --path .env`).

## What's in this build

| Area | Status |
| --- | --- |
| Onboarding: currency → pick services → prices and dates → reminders | ✅ |
| Five tabs: Home, Subs, Calendar, Insights, Settings | ✅ |
| Add from a 34-service catalog, or create a custom subscription | ✅ |
| Weekly, monthly, 3-month, 6-month, annual and custom (every N days/weeks/months/years) cycles | ✅ |
| Active, paused and cancelled states; payment and price history | ✅ |
| Free-trial tracking with countdown and warnings | ✅ |
| Local renewal reminders (7, 3 or 1 day before, or on the day), rebuilt on every change | ✅ (iOS/Android) |
| Month calendar, 8-week schedule, `.ics` calendar export | ✅ |
| Insights: monthly/yearly totals, 6-month charge projection, categories, most expensive, rule-based suggestions | ✅ |
| Cancellation assistant: official links where known, "requested" and "cancelled" tracking | ✅ |
| Free plan limit (5), Pro paywall and subscriptions through the App Store and Google Play | ✅ (needs RevenueCat: see below) |
| Settings: profile, account, cloud sync status, reminders, currency, language, appearance, Pro and purchase history, privacy, connected accounts, log out, delete account | ✅ |
| Export: CSV (free), PDF spending report (Pro), JSON backup and restore, delete all data | ✅ (CSV/PDF sharing needs a development build) |
| Languages: English, Uzbek, Russian (Settings, tabs and dialogs; other screens are English for now) | ✅ |
| Sign in with Apple (iOS), Google (iOS and Android) or an email code (everywhere); cloud sync across devices, sign out, delete account | ✅ (needs a Supabase project, and provider setup for Apple and Google: see below) |
| Light and dark mode, dynamic type limits, screen-reader labels | ✅ |
| Liquid Glass look: floating blurred tab bar with an add button, glass and dark theme tokens, rows tinted with each service's colour | ✅ (the blur needs a development build; Expo Go and web show the translucent fill) |
| Home quick actions (Scan receipt, AI Advisor, Calendar) and a "Highest: …/mo" smart insight | ✅ |
| AI Advisor (Pro): ask about your subscriptions, answered by Claude from your own list | ✅ (needs Supabase, the `ai-advisor` function and an Anthropic API key: see below) |
| Receipt scanning (Pro): photo or screenshot → a pre-filled subscription you check before saving | ✅ (same setup, `scan-receipt` function; the camera needs a phone) |
| Find subscriptions in Gmail receipts (App Store, Google Play, Netflix, Spotify and more) | ✅ (iPhone/Android, needs Google setup: see below) |
| Insights: AI quota cards, 12-month forecast by category, what-if simulator | ✅ |
| Currency conversion: totals, forecasts, calendar sums, insights and the PDF report convert every subscription into your main currency at daily rates (each subscription still shows its own price) | ✅ (works without setup; with Supabase, schedule `refresh-rates`: see below) |

### Not built yet

- **Server-side reminders** (Supabase scheduled jobs + push). Reminders are local notifications only.
- **Family sharing.** Totals in other currencies are listed separately, never converted with made-up rates.

## Cloud sync (Supabase)

Without configuration the app runs local-only and hides sign-in. To turn sync on:

1. Create a project at [supabase.com](https://supabase.com).
2. Apply the schema: with the Supabase CLI, `supabase link` then `supabase db push`. Or open **SQL Editor** and run each file in `supabase/migrations/`, oldest first.
3. **Authentication → Email Templates → Magic Link**: add the code to the email, e.g. `Your Renewly code is {{ .Token }}`. The app signs in with this 6-digit code, so it needs no deep links. Without this step, users get a link and no code.
4. Copy `.env.example` to `.env` and fill in **Project URL** and the **anon/publishable key** from Project Settings → API. Restart `npx expo start`.

For production, set up a custom SMTP provider under Authentication → SMTP: Supabase's built-in email is rate-limited and meant for testing.

### How sync works

- **Local-first.** Every change is saved on the device straight away and queued. Sync runs about 1.5 s after a change, when the app returns to the foreground, every 5 minutes, and from Settings → Cloud Sync & Backup → Sync now. Offline edits upload later.
- **Conflicts: the latest edit wins**, per subscription, based on when the user made the edit. The database enforces this too (`keep_newest` trigger), so an out-of-date device can't overwrite newer data.
- **Deletes** are recorded as tombstones (`deleted_at`) so they reach your other devices, and a deleted subscription can't come back from a stale device.
- **Pulls are incremental**, using a server-side change cursor (`server_updated_at`, then `id`), so device clocks never cause skipped rows.
- **First sign-in** uploads what's on the device and downloads what's in the account (merged, nothing overwritten). Signing in on a new device restores everything and skips onboarding.
- **Sign out** uploads pending changes first, then removes the data from the device. **Delete account** removes the account and all synced data from the server.
- **Synced:** subscriptions (with price and payment history), currency, name, default reminders, reminder time. **Per device:** notification permission. Pro isn't synced by Renewly: it comes from RevenueCat, which links purchases to the account (see below).

### Security

Row Level Security is on for every table: users can only read and write their own rows, can't transfer ownership, and can't hard-delete. Users can't write their own Pro entitlement. `supabase/tests/rls_test.sql` and `supabase/tests/pro_limit_test.sql` check this, along with the conflict rules, the free plan limit and account deletion, against real Postgres in CI.

## Sign in with Apple and Google

The sign-in screen offers **Continue with Apple** and **Continue with Google** above the email code. There is no separate sign-up: the first sign-in with Apple, Google or an email code creates the account, and later ones sign in to it. On the welcome screen, "I already have an account" opens the same screen.

- **iPhone and Android** use the system's own sign-in sheet and hand the provider's ID token to Supabase (`signInWithIdToken`), so there are no browser redirects. Android has no Apple button, and Google needs a development or store build (it isn't in Expo Go).
- **Web** sends the browser to Google or Apple through Supabase and back to the page the user started on, where the app finishes signing in (PKCE). If the user cancels or the provider refuses, the sign-in screen says so.

A button only shows once its setup below is done; until then the email code is offered alone. Google and Apple share the user's name, which fills in their profile name if it's empty.

Supabase links sign-ins with the same verified email to one account. Someone who chooses Apple's "Hide My Email" gets a relay address, so that's a separate account from their email sign-in.

**Apple** (iOS):

1. Apple Developer → Certificates, Identifiers & Profiles → Identifiers → `app.renewly`: turn on **Sign in with Apple**. The app config already sets the entitlement (`ios.usesAppleSignIn` in `app.config.ts`).
2. Supabase → Authentication → Sign In / Providers → **Apple**: enable it and set **Client IDs** to `app.renewly`. Add `host.exp.Exponent` too to try it in Expo Go. Native sign-in needs no secret key there.
3. **Account deletion.** Apple requires apps to revoke a user's Sign in with Apple tokens when they delete their account. When an Apple user deletes their account on iOS, Apple asks them to confirm, then the `apple-revoke` Edge Function revokes the tokens before the account goes. Set it up once:
   - Apple Developer → Keys → **+** → Sign in with Apple, for the `app.renewly` App ID. Download the `.p8` file (only once) and note the **Key ID** and your **Team ID**.
   - Set the secrets and deploy:
     ```bash
     supabase secrets set APPLE_TEAM_ID=... APPLE_KEY_ID=... APPLE_CLIENT_ID=app.renewly APPLE_PRIVATE_KEY="$(cat AuthKey_XXXXXXXXXX.p8)"
     supabase functions deploy apple-revoke
     ```
   If revoking fails (Apple is down, or the function isn't deployed), the account is still deleted: the user's data never waits on Apple. Revoking needs Apple's sign-in sheet, so it happens only when the account is deleted from an iPhone or iPad. Anyone can also remove Renewly under Settings → Apple Account → Sign in with Apple.

**Google** (iOS and Android):

1. Google Cloud Console → APIs & Services → set up the **OAuth consent screen**, then create three **OAuth client IDs**:
   - **Web application.** Its client id goes in `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`; Google issues the ID tokens for it.
   - **iOS**, bundle id `app.renewly`. Its client id goes in `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. `app.config.ts` turns it into the URL scheme the iOS app needs.
   - **Android**, package `app.renewly`, with the SHA-1 fingerprint of each signing key: your debug or EAS key (`eas credentials`) and, for Play Store builds, the **app signing key** from Play Console → Setup → App signing. Nothing from it goes in the app; Google matches the signature.
2. Supabase → Authentication → Sign In / Providers → **Google**: enable it. **Client IDs**: the web client id, then a comma, then the iOS client id. **Client secret**: the web client's secret. Turn on **Skip nonce checks**: Google's iOS SDK adds a nonce the app can't see.
3. Build the app with the variables set (`npx expo run:ios`, `npx expo run:android` or `eas build`). Expo Go hides the Google button.

Signing out also signs out of Google on the device, so the next sign-in shows the account picker.

**Web** (Google and Apple):

1. Supabase → Authentication → URL Configuration: set **Site URL** to where the web app is hosted and add it to **Redirect URLs** (for example `https://renewly.example/**`, plus `http://localhost:8081/**` for `npx expo start --web`). Supabase only sends users back to these.
2. **Google:** in Google Cloud Console, open the **Web application** client from step 1 above and add `https://<project-ref>.supabase.co/auth/v1/callback` under **Authorized redirect URIs**. Nothing else changes: the web button shows whenever `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` is set.
3. **Apple:** Apple Developer → Identifiers → **+** → **Services IDs**, for example `app.renewly.web`. Turn on **Sign in with Apple**, choose the `app.renewly` App ID, add the domain `<project-ref>.supabase.co` and the return URL `https://<project-ref>.supabase.co/auth/v1/callback`. Then in Supabase → Sign In / Providers → **Apple**, add the Services ID to **Client IDs** (after `app.renewly`) and fill in **Secret Key (for OAuth)** with the secret Supabase's Apple page generates from your Sign in with Apple key (`.p8`). Apple makes these secrets expire after at most six months, so renew it before then. Finally set `EXPO_PUBLIC_APPLE_SERVICES_ID=app.renewly.web` to show the button.

## Pro subscriptions (RevenueCat)

Pro is sold as an auto-renewing subscription, annual ($19.99, with a 7-day free trial for eligible users) or monthly ($2.99, no trial), with identical features, through the App Store and Google Play, managed by [RevenueCat](https://www.revenuecat.com). Without a RevenueCat key, release builds say Pro is available in the iPhone and Android apps; development builds show a "Preview Pro" button that unlocks Pro locally.

**Setup**

1. In App Store Connect and Google Play Console, create two auto-renewable subscriptions in one subscription group: `renewly_pro_annual` ($19.99/year) and `renewly_pro_monthly` ($2.99/month). Give the **annual** one a 7-day free introductory offer (App Store: introductory offer, free, 1 week; Play: a free-trial offer on the base plan). The monthly one has no trial. The stores decide who is still eligible; the paywall shows the trial ("Start your 7-day free trial") only to them.
2. In RevenueCat, create a project with an iOS and an Android app and connect them to the stores (App Store Connect API key with in-app purchase access; Google Play service account).
3. Create an **entitlement** with the identifier `pro_access` and attach both products. (Earlier builds used `pro`; the app and server now read only `pro_access`.)
4. Make the **current offering** (`default`) contain the annual product as the **Annual** package and the monthly product as the **Monthly** package. Prices on the paywall come from the store, localized, so they always match what the user pays.
5. Put the public SDK keys in `.env`: `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (`appl_…`) and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (`goog_…`).
6. Set `EXPO_PUBLIC_TERMS_URL` and `EXPO_PUBLIC_PRIVACY_URL`. Apple requires links to both on the paywall, and they are shown only when set.

Real purchases need a native build, because Expo Go doesn't include RevenueCat's native code: `npx expo run:ios`, `npx expo run:android`, or an EAS development build. To try the flow in Expo Go or on web, set `EXPO_PUBLIC_REVENUECAT_TEST_KEY` to your RevenueCat **Test Store** key (`test_…`): purchases are simulated, nobody is charged, and the paywall says so.

**How it works**

- **The store is the source of truth.** The app reads the `pro_access` entitlement from RevenueCat and caches it on the device, so the free-plan limit still works offline and at launch. Renewals, cancellations, refunds and billing problems reach the app through RevenueCat's customer info updates.
- **Pro follows the Renewly account.** When the user signs in, RevenueCat's user becomes their Supabase user id, so a purchase made on one device unlocks Pro on their other devices. A purchase made before signing in normally carries over to the account on sign-in; if it doesn't, "Restore purchases" moves it, following the project's *transfer behavior* setting in RevenueCat. Signing out returns RevenueCat to an anonymous user.
- **Restore purchases** is on the paywall and in Settings, for reinstalls and new devices without an account.
- **Manage subscription** opens the store's subscription settings. Deleting a Renewly account doesn't cancel a store subscription, and the confirmation says so.
- **The paywall** opens from the feature the user tried to use (`openPaywall('spending_forecast')` in `src/lib/nav.ts`) and its headline speaks to that feature (`paywallCopy` in `src/pro/features.ts`). Annual is preselected; each plan card shows its full price and renewal terms ("After your 7-day trial, automatically renews at $19.99/year unless cancelled.", "Billed monthly. No free trial."), with Restore purchases, Terms of Use and Privacy Policy below. Features that aren't built yet are listed with a "Soon" badge.
- **What Pro unlocks** is decided in one place, `src/pro/features.ts` (`FEATURE_ACCESS`, `canUseFeature`, `canAddSubscription`). Screens use `useFeatureAccess()`. Today that gates: more than 5 subscriptions, the 3/6/12-month forecast and monthly chart, spending by category and most expensive, and price-change alerts in Insights. The monthly overview, calendar, reminders, trial alerts and backup export stay free.
- **Errors**: cancelling a purchase shows nothing. A pending payment (e.g. Ask to Buy), a network problem, or a product already owned each get a specific message.

### The free plan limit on the server

With cloud sync on, the database enforces the free plan's 5 active subscriptions too, so a modified or out-of-date app can't store more. It needs two Edge Functions that tell Supabase who has Pro.

**Setup** (Supabase CLI, after `supabase link`):

1. Apply the migrations: `supabase db push` (adds `20261217000000_pro_limit.sql` and `20261218000000_monetization.sql`).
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

- `entitlements` holds each user's `pro_access` entitlement as RevenueCat reports it, including whether it's a trial, will renew, or has a billing problem (`entitlement_status()` turns that into none, trial, active, grace, cancelled or expired). Only the functions can write it (with the service role); users can read their own row and nothing else.
- **The webhook** fires on purchases, trial starts and conversions, renewals, cancellations, refunds, expirations, billing issues, product changes and transfers. Each event is stored once in `purchase_events` (keyed by RevenueCat's event id, so a retried delivery isn't stored twice). Events can come late, twice or out of order, so the user's Pro state isn't taken from the event: it is re-read from RevenueCat's API. If that fails it answers 500, and RevenueCat retries.
- **`refresh-entitlement`** lets the signed-in app ask for the same re-read straight after a purchase, so the server knows about Pro before the webhook arrives. The app also calls it at launch, which repairs a webhook that never arrived.
- **The limit** (`subscriptions_free_limit` trigger) only blocks writes that add an active or paused subscription: a new one, or reactivating a cancelled one. Edits, pauses, cancellations and deletions always go through, so someone whose Pro has lapsed keeps full use of the subscriptions they have. Expiry is checked against the clock, with the store's billing grace period honoured, so Pro lapses on time even if a webhook is lost.
- **In the app**: if the server refuses a subscription, everything else still syncs. The refused ones stay on the device, queued, and Settings says how many aren't backed up and why. They upload as soon as the account has Pro or a slot is freed. Signing out is blocked while any are waiting, since it would delete them.

### Usage allowances and paywall analytics

Expensive Pro features are metered by the database, not the app, so a modified app can't use more:

| Feature | Free | Pro, per calendar month (UTC) |
| --- | --- | --- |
| AI Subscription Advisor (`ai_advisor`) | 0 | 30 |
| Receipt scanning (`receipt_scanner`) | 0 | 10 |
| Monthly reports (`financial_reports`) | 0 | 4 |

- The Edge Function that does the work calls `select consume_feature('ai_advisor')` **with the user's token** before it starts. It returns how many uses are left, or fails with `RNW02` (needs Pro) or `RNW03` (this month's allowance is used up), counting nothing. It's one statement, so two requests at once can't both slip past the limit.
- `feature_usage_summary()` returns used, allowance and reset date per feature, for a usage screen.
- Allowances live in `feature_allowance()`; keep `PRO_LIMITS` in `src/pro/features.ts` in step.
- `paywall_events` records the funnel for signed-in users: which feature opened the paywall, views, purchase starts, successes, cancellations, errors, restores and closes, with the plan and an optional experiment `variant`. The app can only add its own rows; reading them needs the service role, e.g. for conversion by trigger:
  ```sql
  select trigger,
         count(*) filter (where action = 'view') as views,
         count(*) filter (where action = 'purchase_success') as purchases
  from paywall_events group by trigger order by views desc;
  ```
- Trial starts and conversions come from `purchase_events` (`INITIAL_PURCHASE` with `period_type = 'trial'`, then `RENEWAL`).

### AI Advisor and receipt scanning

Both run in Supabase Edge Functions (`ai-advisor`, `scan-receipt`) that call Claude with your Anthropic API key. The key is a Supabase secret and never reaches the app.

1. Create an API key in the Claude Console (console.anthropic.com → API keys).
2. Set it and deploy:
   ```sh
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase functions deploy ai-advisor
   supabase functions deploy scan-receipt
   supabase db push   # adds refund_feature
   ```

How a request goes:

- The app sends the user's session. The function counts one use with `consume_feature` **as that user**, so Pro and the monthly allowance above are checked in the database; a free user gets `402`, a used-up allowance `429`.
- Then it calls Claude (`claude-opus-5-5`). If the call fails or Claude declines, the use is given back (`refund_feature`, service role only) and the app says nothing was counted.
- Server-side fallback is on: if the model declines a request for policy reasons, the API retries it on its default fallback model before giving up.
- The advisor gets only names, categories, prices, cycles, dates and status, never notes, payment methods or links. Receipt images are sent to Claude and not stored by Renewly; the scan screen asks users to cover card numbers.
- Receipts come back as structured JSON (`is_subscription`, `service_name`, `amount`, `currency`, `billing_cycle`, dates, `is_trial`). Fields the receipt doesn't show stay empty and the review form marks them; nothing is saved until the user taps Add subscription.

## Currency conversion

Each subscription keeps the price and currency you entered. Only sums and comparisons are converted into your main currency (Settings → Currency), at daily rates from [Exchange Rate API](https://www.exchangerate-api.com)'s free open endpoint (`open.er-api.com`). Converted totals carry "≈" and a note with the currencies and the rates' date.

- The app reads the rates from the `exchange_rates` table when Supabase is set up, and straight from the rates service otherwise, or when the table is over 3 days old. The last good rates are kept on the device, so totals still convert offline; rates older than 3 days are still used, with a note saying so.
- A currency the rates don't cover is never guessed: it stays on its own line ("no exchange rate yet").
- The AI Advisor still gets each price in its own currency and lists other currencies separately.

To fill the table once a day:

```sh
supabase db push                                   # adds exchange_rates
supabase secrets set CRON_SECRET=$(openssl rand -hex 32)
supabase functions deploy refresh-rates --no-verify-jwt
```

Then in the SQL editor (enable the `pg_cron` and `pg_net` extensions first), with your project ref and the same secret:

```sql
select vault.create_secret('<CRON_SECRET>', 'refresh_rates_secret');
select cron.schedule('refresh-rates', '17 3 * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/refresh-rates',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'refresh_rates_secret'))
  );
$$);
```

## Find subscriptions in Gmail

Apple doesn't let other apps read someone's App Store subscriptions, so Renewly reads the receipts instead. **Add subscription → Find them in Gmail** asks Google for read-only Gmail access and searches only billing emails from the last 13 months, from:

- the **App Store** (`no_reply@email.apple.com`): name, price, period and renewal date for each subscription;
- **Google Play** (`googleplay-noreply@google.com`): name and recurring price;
- the services in `KNOWN_SENDERS` in `src/importer/receipts.ts` (Netflix, Spotify, OpenAI, Adobe and others): the price from the line that mentions the charge, marked "Check the price".

The newest receipt of each subscription wins. One with no receipt for longer than its billing period is marked "may have ended" and left unticked, and ones already in Renewly are listed but can't be added twice. The user ticks what to add; the free plan limit still applies.

**Privacy.** The emails go from Google straight to the phone, are read there and are never uploaded or stored. The access token is dropped after each import. Renewly can't send, change or delete email.

**Limits.** It reads English-language receipts. It works in the iPhone and Android apps (not Expo Go or the web), and needs the Google sign-in setup above.

**Setup**, in the same Google Cloud project as Google sign-in:

1. APIs & Services → Library → enable the **Gmail API**.
2. OAuth consent screen → Data access → add the scope `https://www.googleapis.com/auth/gmail.readonly`.
3. While the app is in **Testing**, add up to 100 Google accounts under Audience → Test users. Only they can connect Gmail, and Google shows them an "unverified app" warning.
4. **Before a public launch**, Gmail read access is a *restricted* scope: Google must verify the app, and an independent security assessment (CASA) is required every year, which costs money. The built-in privacy policy already describes the Gmail access. Until then, keep the app in Testing.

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
    (tabs)/            index (Home), subscriptions, calendar, insights, profile (Settings)
    settings/          Settings sub-screens: personal, security, sync, notifications, subscription, history, privacy, connected, data
    subscription/      edit (add/edit modal, with catalog picker), [id] (detail)
    onboarding.tsx     first-run flow (guarded by Stack.Protected), incl. "I already have an account"
    account.tsx        sign-in: Apple, Google, email code
    pro.tsx            paywall and Pro status
    import.tsx         find subscriptions in Gmail receipts
  auth/                Sign in with Apple and Google, Gmail permission, Apple token revocation (tested)
  components/          theme tokens, UI kit, MonthGrid, DateField, SubscriptionRow; settings/ (group, row, sheet, profile card)
  importer/            Gmail client and receipt parsers (tested)
  i18n/                English, Uzbek and Russian strings, `useT()` (tested)
  data/                service catalog, categories
  lib/                 money, dates, billing, analytics/insights, reminders, notifications, ics
  pro/                 RevenueCat provider, plans and entitlement logic (tested)
  settings/            account details, CSV/PDF export, file sharing, dialogs (tested)
  state/store.tsx      React context + AsyncStorage persistence, change tracking, auto-sync
  sync/                sync engine (pure, tested), Supabase client and row mapping
supabase/
  migrations/          database schema with Row Level Security, free plan limit
  functions/           Edge Functions (Deno): RevenueCat webhook, refresh-entitlement, apple-revoke
  tests/               RLS, conflict-rule and limit tests (plain Postgres, no Docker)
```

## Next steps

1. Server-side reminder job (Supabase scheduled function + push) as a second layer next to local notifications.
2. Receipt import with OCR and a user-confirmation step.

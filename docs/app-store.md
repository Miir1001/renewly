# Submitting Renewly to the App Store

Everything App Store Connect asks for, ready to copy. Steps marked **(you)** need your Apple account; nothing else is left to code.

## 1. Before the first build (you)

1. **Apple Developer Program** ($99/year): developer.apple.com/programs. Accept the **Paid Apps** agreement and fill in tax and banking in App Store Connect → Business; without it subscriptions can't be sold.
2. **Bundle ID:** Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs, e.g. `com.yourname.renewly`, with **Sign in with Apple** turned on. Use the same value for `RENEWLY_APP_ID` (step 4).
3. **App record:** App Store Connect → Apps → **+** → New App: iOS, name **Renewly** (add a word if it's taken, e.g. "Renewly: Subscription Tracker"), primary language English (U.S.), the bundle ID above, SKU `renewly-ios`.
4. **Build settings** (once, from the project folder):
   ```bash
   npx eas-cli login
   npx eas-cli init
   npx eas-cli env:set --environment production --name RENEWLY_APP_ID --value com.yourname.renewly --visibility plaintext
   npx eas-cli env:set --environment production --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_xxx --visibility plaintext
   npx eas-cli env:set --environment production --name EXPO_PUBLIC_SUPPORT_EMAIL --value you@example.com --visibility plaintext
   npx eas-cli env:set --environment production --name EXPO_PUBLIC_PRIVACY_URL --value https://…/privacy.html --visibility plaintext
   npx eas-cli env:set --environment production --name EXPO_PUBLIC_TERMS_URL --value https://…/terms.html --visibility plaintext
   ```
   **Crash reports (recommended):** create a free account at sentry.io, then a React Native project called `renewly`. Copy its DSN, and create an auth token under Settings → Auth Tokens (it uploads source maps so reports show real code lines):
   ```bash
   npx eas-cli env:set --environment production --name EXPO_PUBLIC_SENTRY_DSN --value https://…ingest.sentry.io/… --visibility plaintext
   npx eas-cli env:set --environment production --name SENTRY_ORG --value your-sentry-org --visibility plaintext
   npx eas-cli env:set --environment production --name SENTRY_PROJECT --value renewly --visibility plaintext
   npx eas-cli env:set --environment production --name SENTRY_AUTH_TOKEN --value sntrys_… --visibility secret
   ```
   Do the same for `preview` to get reports from TestFlight builds. Without the DSN, crash reporting stays off.
   The Supabase URL and public key are already in `eas.json`. Google sign-in is optional: add `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` the same way once it's set up (README → Sign in with Apple and Google); without them the Google button is hidden.
5. **Subscriptions** (README → Pro subscriptions): in App Store Connect create the group "Renewly Pro" with `renewly_pro_annual` ($19.99/year, 7-day free trial) and `renewly_pro_monthly` ($2.99/month); in RevenueCat the entitlement `pro_access` and the `default` offering. Each subscription needs a display name, description and a **review screenshot** of the paywall.
6. **Legal and support pages:** run `SUPPORT_EMAIL=you@example.com node scripts/build-legal.mjs`, then drag the `legal-site` folder onto app.netlify.com/drop (or any static host). Use its `privacy.html`, `terms.html` and `index.html` (support) URLs below and in step 4.

## 2. Build and upload

```bash
npm run build:ios
npm run submit:ios
```

The build appears in App Store Connect → TestFlight after processing (10–30 minutes). Install it with TestFlight and test a Sandbox purchase before submitting.

## 3. App information

| Field | Value |
| --- | --- |
| Name | Renewly |
| Subtitle (30) | Track every subscription |
| Category | Finance (secondary: Productivity) |
| Age rating | 4+ (answer "None" to every question; no unrestricted web access, no gambling, no user-generated content shared with others) |
| Price | Free (with in-app subscriptions) |
| Privacy Policy URL | your `privacy.html` |
| Support URL | your `index.html` |
| Marketing URL | optional |
| Copyright | 2026 your name |
| Export compliance | Uses only standard encryption (already declared in the build; App Store Connect won't ask) |

**Promotional text (170):**
Know what you pay and when. Renewly reminds you before every renewal and free-trial end, so you never pay for a subscription you forgot about.

**Keywords (100):**
`subscription,tracker,bills,renewal,reminder,budget,trial,spending,recurring,cancel,manager,expenses`

**Description:**
```
Renewly keeps every subscription in one place and reminds you before you pay.

KNOW WHAT YOU PAY
• Add Netflix, Spotify, iCloud+, ChatGPT and 30+ popular services in a tap, or any custom subscription
• See your real monthly and yearly cost, in your currency, with other currencies converted at daily rates
• Spot price rises, overlapping services and big annual renewals

KNOW WHEN YOU PAY
• Reminders days before each renewal and before free trials end
• A calendar of every upcoming payment
• Mark payments as paid, pause or cancel subscriptions and keep their history

STAY IN CONTROL
• No bank login and no card numbers, ever: you decide what goes in
• Works offline and without an account; sign in with Apple, Google or email to sync across devices
• Export to CSV or a JSON backup at any time, and delete everything in one tap

RENEWLY PRO
• Unlimited subscriptions (free plan: 5)
• AI Advisor: ask what you could cancel or how much you spend, answered from your own list
• Receipt scanning: photograph a receipt and Renewly fills in the subscription
• Spending forecast, what-if simulator and PDF reports

Renewly Pro is $2.99 a month or $19.99 a year with a 7-day free trial. Payment is charged to your Apple ID. Subscriptions renew automatically unless cancelled at least 24 hours before the end of the period; manage them in Settings → Apple ID → Subscriptions.

Terms of Use: <your terms.html URL>
Privacy Policy: <your privacy.html URL>
```

## 4. App Privacy (the "nutrition label")

App Store Connect → App Privacy → Get Started. **Data used to track you: No.** Declare these as **collected, linked to the user, not used for tracking**:

| Data type | Purpose | Why |
| --- | --- | --- |
| Contact Info → Email Address | App Functionality | Signing in and syncing (optional) |
| Contact Info → Name | App Functionality | Shown in the profile, shared by Apple/Google sign-in |
| Identifiers → User ID | App Functionality | The account ID used for sync and purchases |
| Purchases → Purchase History | App Functionality | RevenueCat checks your Pro subscription |
| Financial Info → Other Financial Info | App Functionality | The subscriptions and prices you enter, when synced |
| Usage Data → Product Interaction | Analytics | Paywall views and purchase steps |
| Diagnostics → Crash Data | App Functionality | Crash reports (Sentry). **Not linked** to the user |
| User Content → Photos or Videos | App Functionality | Receipt photos, sent for reading and not stored |
| User Content → Other User Content | App Functionality | AI Advisor questions |

Nothing is collected for third-party advertising, and nothing is sold. Gmail import reads emails on the device and never sends them anywhere, so it adds nothing to this label.

**Gmail import** only appears once Google sign-in is set up. Gmail read access is a restricted Google scope: until Google has verified the app (with a yearly CASA security assessment), only the test users you add in Google Cloud can use it. Leave Google unset for the first release if you haven't done this; the button then stays hidden.

## 5. App Review notes

Sign-in is optional, so no demo account is needed:

```
Renewly works fully without an account: tap "Get started" on the welcome screen.
Sign-in (Apple, Google or a one-time email code) is optional and only syncs data between devices.
Renewly Pro is an auto-renewable subscription (renewly_pro_annual with a 7-day free trial, renewly_pro_monthly). Open Settings → Renewly Pro, or try to add a 6th subscription, to see the paywall. Restore purchases, Terms of Use and Privacy Policy are linked at the bottom of the paywall.
The AI Advisor and receipt scanner are Pro features; they send only subscription names, prices and dates (or the receipt photo) to our server, which calls Anthropic's Claude.
Account deletion: Settings → Delete Account (also revokes Sign in with Apple).
The app does not access bank accounts and never asks for card numbers.
```

## 6. Screenshots

Required: **6.9-inch iPhone** (1320 × 2868), 3 to 10 of them; App Store Connect scales them for smaller iPhones. The app is iPhone-only, so no iPad screenshots are needed. Take them in the iOS Simulator (iPhone 17 Pro Max, ⌘S) or on the TestFlight build. Suggested order:

1. Home: monthly total, upcoming renewals and the smart insight
2. Subscriptions list
3. Calendar of payments
4. Insights: spending by category and the forecast
5. Reminders before a renewal
6. Renewly Pro: AI Advisor answering a question

## 7. Common rejection reasons, already handled

- Sign in with Apple is offered wherever Google sign-in is (Guideline 4.8).
- Accounts can be deleted in the app, and Apple tokens are revoked (5.1.1(v)).
- The paywall shows price, period, trial terms, auto-renewal, Restore purchases, Terms of Use and Privacy Policy (3.1.2).
- Purchases go through Apple in-app purchase only (3.1.1).
- Camera and photo permission prompts explain why (5.1.1).
- No placeholder content: real icon and launch screen; development-only buttons are hidden in release builds.
- The privacy manifest declares the system APIs the app uses.

# dameen

A student social and learning app. The TypeScript npm workspace contains a React + Vite site, a React Native + Expo app, a Hono Worker and a shared design and product layer.

| Path | What lives here |
| --- | --- |
| `apps/web` | Responsive Vite app, browser session storage and image picker |
| `apps/mobile` | Expo app, native image picker, safe areas and SecureStore |
| `apps/api` | Hono routes, Wrangler config and D1 migrations |
| `packages/core` | Themes, logo and icons, accessible components, shared screens, typed API client and demo fixtures |
| `scripts` | Local API and browser checks, preview packaging and logo generation |

## Review the previews

Open `dameeland-web-preview.html` or `dameeland-mobile-preview.html` in a browser. The mobile preview is the Expo browser export inside a 390 × 844 frame that scales down to the viewport. Both files work offline. Tap through all three intro slides or use **Skip**, then choose **Explore demo**. Demo state resets on refresh. Use a test email and a test password if you want to exercise the demo signup form.

In the demo, try creating an image post, liking and reposting a card, leaving a comment, opening a story, following a classmate, sending Ada a message or finishing the daily quiz. Use the moon button or **Profile → Settings** to switch themes.

The original design skill governs colors, typography, the avatar rule, layout and onboarding. The HTML prototype governs the flow and demo cast. The full project export and App Screens board supply additional screen states and desktop composition. Both uploaded Markdown files contain the same one-line title.
The apps render the Hugeicons Stroke Rounded set as vectors. The original icon sprite remains available among the design references.

## Run with the local Worker

Use Node.js 24.3 or newer on the 24 release line, or Node.js 26 and npm. From the workspace root:

```bash
npm ci
npm run db:local
npm run dev:api
```

In a second terminal:

```bash
npm run dev:web
```

Open `http://localhost:5173` for the live local flow, or `http://localhost:5173/?demo=1` for sample data. Vite proxies API and WebSocket traffic to Wrangler on port 8787. A production Vite build can target a Worker using `VITE_API_URL`, with its exact web origin allowed by the Worker config.

```bash
npm -w @dameeland/mobile run start -- --go --lan
```

Scan the Metro QR code using Expo Go for SDK 58 on a phone connected to the same network. If LAN access is unavailable, sign into Expo from `apps/mobile` with `npx expo login`, then run `npm -w @dameeland/mobile run start -- --go --tunnel` from the workspace root.

The mobile app uses the same live Worker as dameen.app by default. Set `EXPO_PUBLIC_DEMO=1` to start in demo mode. To connect a simulator or physical device to the local API, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env.local`. Use `http://localhost:8787` for iOS Simulator or `http://10.0.2.2:8787` for the standard Android emulator. For a physical device, use the development machine's LAN address and start Wrangler with `npm -w @dameeland/api run dev -- --ip 0.0.0.0` on a trusted local network.

## Production deployment

Apply pending D1 migrations and deploy the apps from the repository root while signed into the existing Cloudflare account. Migration 0016 adds the media type used by post creation and the feed.

```bash
npx wrangler d1 migrations apply dameeland --remote --config apps/api/wrangler.jsonc
npx wrangler deploy --config apps/api/wrangler.jsonc
npm run deploy:web
```

The owner account is named by a Worker secret, not by source code. Set it once before deploying, using the exact email the owner signs in with, otherwise the owner loses automatic admin and verified status. The address only counts after it is verified, which happens through Google sign-in or a password reset code.

```bash
npx wrangler secret put OWNER_EMAIL --config apps/api/wrangler.jsonc
```

Private chat media and group photos are served through expiring signed links. Set a signing key before deploying, any long random string. If it is missing the Worker falls back to `GOOGLE_CLIENT_SECRET`, and if neither exists private media is refused rather than exposed.

```bash
npx wrangler secret put MEDIA_SIGNING_KEY --config apps/api/wrangler.jsonc
```

Apply migration 0041 before deploying the Worker, because the new code reads `users.email_verified`. Apply migration 0042 before deploying the Worker too, because chat sockets now use one-time tickets stored in `socket_tickets`.

Security headers for dameen.app are set in `apps/web/functions/_middleware.ts`. The Content-Security-Policy ships in report-only mode, so it logs problems in the browser console without blocking anything. After deploying, use the app with DevTools open (sign in, Google sign-in, chat, calls, uploads, stories, games) and look for "Content Security Policy" messages. When there are none, set `CSP_MODE=enforce` in **Workers & Pages → dameeland → Settings → Variables and secrets** and redeploy. If the API ever moves to its own domain, set `PUBLIC_API_ORIGIN` there too, or the app's requests will be blocked once the policy is enforced.

In Cloudflare, open **Workers & Pages → dameeland → Custom domains** and add `dameen.app`. Wait for the domain to show **Active**. This attaches the site to the existing Pages project. The Worker accepts both the custom domain and the existing Pages URL for API requests and chat. Google sign-in continues to use the registered Worker callback. Browser sessions are tied to the site's origin, so users coming from the Pages URL sign in again on `dameen.app`.

Rebuild and install the native app to see the new display name. The Android package and iOS bundle identifier are preserved so updates keep the existing app identity.

## Account recovery

Apply the D1 migrations, including `0009_password_resets.sql` and `0017_welcome_email.sql`. Verify a sender domain in Resend and create a key with Sending access for that domain. From the repository root, run these commands and enter the values at the Wrangler prompts.

```bash
npx wrangler secret put RESEND_API_KEY --config apps/api/wrangler.jsonc
npx wrangler secret put RECOVERY_FROM --config apps/api/wrangler.jsonc
```

Set `RECOVERY_FROM` to a sender on the verified domain, such as `dameen <accounts@dameen.app>` if `dameen.app` is verified in Resend. For local development, set both values in `apps/api/.dev.vars`. From the login screen, users can request a username reminder or a single-use password reset code by email. Reset codes have five characters and expire after 15 minutes. A successful password reset ends previous sessions. Resend also sends one welcome email per account. New accounts receive it after signup. Existing accounts receive it when they next open the app with an active session or sign in.

## Admin access

Create a regular account, get its immutable user ID from the authenticated `GET /api/me` response, then set `ADMIN_USER_IDS` on the Worker to that ID. Separate multiple IDs with commas. For local development, set it in `apps/api/.dev.vars`. Reopen the app after changing the allowlist and go to **Profile → Settings → Admin dashboard**.

Apply D1 migration `0007_admin_accounts.sql` before running the updated API. It returns previously self-selected tech accounts to student status. Admins can reassign the tech role, which grants a verified badge and a rounded-square avatar. Regular accounts can receive an independent badge. The dashboard shows activity totals and recent signups, posts, and comments. It displays only aggregate counts for private messages. Existing accounts without a recorded signup date are included in total users.

## Teacher gold check

Apply D1 migration `0010_teacher_badge.sql`. Admins can give or remove a gold check for any account from **Admin dashboard → Accounts** (**Give gold check** / **Remove gold check**). Only admins can change it, and the API ignores it everywhere else. It is separate from the purple verified badge and takes precedence over it, and the account's detail line shows **Teacher**. The Overview tab counts teachers.

## Date of birth and birthdays

Apply D1 migration `0011_birthdays.sql`. Sign-up (email and Google) asks for a date of birth. Other people only ever see the month and day, never the year. Friends you follow who have a birthday today appear in a **Birthdays today** card on Home, and **Wish happy birthday** sends them a normal chat message (one wish per person per year, enforced by the API). Accounts created before this change have no date of birth, so they see an **Add your birthday** card until they save one.

## Demo

**Explore demo** is on the log-in and sign-up screen of every build, web and mobile. It uses sample data only and nothing is saved. Logging out of the demo returns to the normal log-in screen.

## Stories

Stories last 12 hours and are not stored in D1. Each author's active stories sit in one Workers KV key (`stories:<userId>`) that carries a 12-hour expiration, and story photos go in R2 under `stories/<userId>/<storyId>`. The API also checks every story's timestamp on every read, so nothing is served after 12 hours even if KV or R2 cleanup lags, and the app hides stories the moment they expire. Followers see a story, plus the author. Each person can have up to 10 active stories, and a feed request reads at most 40 followed authors. Authors can delete their own stories.

Before deploying, create the namespace with `npx wrangler kv namespace create STORIES` and put its ID in `apps/api/wrangler.jsonc`. As a storage backstop, add an R2 lifecycle rule on `dameeland-media` that deletes objects with the `stories/` prefix after 1 day. Expired photos are also deleted whenever the author posts or deletes a story.

Apply migration `0008_reaction_analytics.sql` to enable 7- and 30-day analytics. The overview refreshes every 30 seconds while open. Charts group activity by UTC day. Like and repost charts count currently active reactions by the date they were added. Earlier reactions without timestamps still count in the lifetime totals.

## Implemented flows

- Three onboarding slides with one post card per slide, signup and login, light/dark/system themes, responsive navigation, profiles, feed, Explore, Messages, Learn, Play and Settings.
- Profiles can upload a picture and cover from the device photo picker. Followers and Following open paginated lists of linked profiles. In preview mode, selected photos and follow changes are local to the demo session.
- The local API persists accounts and sessions, posts, comments, idempotent likes and reposts, follows and direct message history in D1. R2 stores image attachments. One Durable Object per conversation broadcasts new messages to authorized participants.
- Learn opens a chapter-based maths lesson, the progress dashboard, and a working study timer. Play opens Quiz Duel, the games hub, and the sample leaderboard and rewards. Home opens the events and birthday screens. The preview’s Settings page links to the screen states, design system, and logo board.
- The teacher dashboard, focus room, social events, birthdays, rewards, stories, group conversations and call screens use local preview data. The app renders the call, voice-note and video story interfaces as simulations. The lesson uses written sample chapters. Preview actions are held in memory, and some reset when you leave the screen. Live audio/video, shared classroom records and cross-device progress still require backend or media integration.

## Startup and lazy loading

The web and Expo apps share an animated logo loader during startup and session restore. The eyes stay still when reduced motion is enabled. The secondary screens load when opened, and Expo initializes its image picker when an attachment is requested.

The normal Vite build emits a separate secondary-screen chunk. Use `npm run build:previews` to make self-contained offline HTML files with the modules embedded and evaluated when needed.

## Google sign-in

Create a Google OAuth client of type **Web application**. Set `GOOGLE_CLIENT_ID` and `GOOGLE_REDIRECT_URI` on the API Worker and set `GOOGLE_CLIENT_SECRET` as a Worker secret. Register the exact Worker callback URL, such as `https://api.example.com/api/google/callback`, as an authorized redirect URI on that client. Apply the D1 migrations before deploying the Worker.

New accounts choose a unique, case-insensitive username (3–24 letters, digits or underscores). The app checks availability while typing and the database enforces uniqueness on sign-up. Existing accounts can still log in with their current credentials.

Web uses a pop-up. On a phone, complete the Google flow in the system browser and return to the app. The offline previews show the Google buttons and support email-based demo accounts. Existing password accounts keep their existing login method if their email matches a new Google sign-in attempt.

## Checks and builds

With the local Worker running, `npm test` tests signup, login, logout, feed, image round trips through R2, follow filtering, reactions, comments, private room access and a Durable Object WebSocket broadcast.

With both development servers running:

```bash
npx playwright install chromium
npm run test:browser
```

The web app falls back to the deployed API when `VITE_API_URL` is unset. For the live signup, posting and logout steps to hit your local Worker, start the web server with an empty value so requests go through the Vite proxy: `VITE_API_URL= npm run dev:web`.

The browser check covers the 390 px layout, desktop navigation, onboarding, social interactions, quiz results and API-backed signup, session restore, posting and logout.

```bash
npm run typecheck
npm run build
npm run build:mobile
npm run build:previews
```

Expo exports iOS and Android bundles as well as the browser build. Open the mobile HTML for interactive browser review or run Expo on a compatible device to exercise native integrations.

## Testing real calls

Calls use the authenticated chat room WebSocket for signaling and direct WebRTC with Cloudflare STUN for media. TURN is disabled. During this pilot both users must keep the same one-to-one chat open in the foreground. The hosted demo still shows the simulated calls.

1. Run `npm ci`, apply the local D1 migrations with `npm run db:local`, then start the API and Vite in separate terminals with `npm run dev:api` and `npm run dev:web`.
2. Open `http://localhost:5173` in two separate browser profiles. Create two test accounts, find the other account from Explore, open the same chat on both sides and tap **Voice call** or **Video call**.
3. For physical Android, install Android Studio's SDK and platform tools, enable USB debugging, and connect the phone. Run `adb reverse tcp:8787 tcp:8787`, set `EXPO_PUBLIC_API_URL=http://127.0.0.1:8787` for the Android development session, and run `npm exec --workspace @dameeland/mobile -- expo run:android --device`. For an Android emulator use `http://10.0.2.2:8787`. Use the development build with native WebRTC included.
4. Verify ringing, answer and decline, two-way audio and video, mute, camera toggle, and hang-up from either side. Cross-network testing requires both devices to reach the same HTTPS backend. If direct WebRTC cannot connect on a particular network, the pilot times out without using a paid relay.

To use a deployed backend, set `VITE_API_URL` for web and `EXPO_PUBLIC_API_URL` for Android to the same HTTPS API origin. Set `ALLOWED_ORIGIN` on the Worker to the exact web app origin and deploy the updated Worker so it can relay call signals.

## Ads

Ads are built in but switched off. Nothing shows until you add your Google IDs, and nothing shows in demo mode. Placements: the Home feed (one ad after every fifth post), a strip under the Peek videos, and the bottom of Explore and Learn. Every ad is labelled "Sponsored".

Under-18s are treated as minors. Accounts under 13 are marked child-directed, accounts aged 13 to 17 are marked under the age of consent, and an account with no date of birth is treated like a teenager. Google then serves only non-personalised ads to them. Only accounts aged 18 or over get normal ads.

**Web (Google AdSense).** Apply at adsense.google.com for `dameen.app`, then paste the line AdSense gives you into `apps/web/public/ads.txt`. Create four display ad units and set their IDs before building, for example in `apps/web/.env.production`:

```
VITE_ADSENSE_CLIENT=ca-pub-0000000000000000
VITE_ADSENSE_SLOT_HOME=0000000001
VITE_ADSENSE_SLOT_PEEK=0000000002
VITE_ADSENSE_SLOT_EXPLORE=0000000003
VITE_ADSENSE_SLOT_LEARN=0000000004
```

Then run `npm run deploy:web`. A placement with no slot ID stays off. An ad that is blocked or has no fill collapses instead of leaving a blank box. The content security policy is still report-only; the Google ad hosts are already listed, but test with ads on before setting `CSP_MODE=enforce`.

**Android (Google AdMob).** Create an AdMob app and four banner units. Replace the sample app ID `ca-app-pub-3940256099942544~3347511713` in `apps/mobile/android/app/src/main/AndroidManifest.xml` and in `apps/mobile/app.json` with your own, and add the unit IDs to `apps/mobile/.env.production`:

```
EXPO_PUBLIC_ADMOB_BANNER_HOME=ca-app-pub-0000000000000000/0000000001
EXPO_PUBLIC_ADMOB_BANNER_PEEK=ca-app-pub-0000000000000000/0000000002
EXPO_PUBLIC_ADMOB_BANNER_EXPLORE=ca-app-pub-0000000000000000/0000000003
EXPO_PUBLIC_ADMOB_BANNER_LEARN=ca-app-pub-0000000000000000/0000000004
```

The AdMob library is native code, so an over-the-air update cannot add it. Build and install a new APK with `npx eas-cli build --platform android --profile preview`. Older installs ignore ads safely and keep receiving normal updates. In a development build, Google's test banner shows when no unit ID is set, so you can check the layout first.

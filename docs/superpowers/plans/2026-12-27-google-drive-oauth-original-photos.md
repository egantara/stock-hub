# Google Drive OAuth Original Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move product-photo uploads from the quota-less service account to one Google OAuth account while keeping Google Sheets service-account access and existing photo workflows.

**Architecture:** Build a small OAuth Drive client from three production environment variables and use it only for photo writes. Keep the current service-account Google client for Sheets. The existing photo adapter receives the OAuth Drive client, stores original bytes in the configured folder, and writes only Drive URLs to `PHOTOS`; a local one-time script obtains the offline refresh token.

**Tech Stack:** Node.js ESM, `googleapis` OAuth2/Drive v3, Node test runner, Vercel environment variables.

**Spec:** `docs/superpowers/specs/2026-12-27-google-drive-oauth-original-photos-design.md`

## Global Constraints

- Google Sheets continues to use the existing service-account credentials.
- Photo writes require `GOOGLE_DRIVE_OAUTH_CLIENT_ID`, `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET`, and `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN`; never fall back to service-account Drive for photo writes.
- Keep folder ID `184Gr1r6Zbu3UR2kB86Etg1q8KDLbT-W_` in production configuration; do not commit secrets or token values.
- Existing base64, HTTPS, and Drive photo references remain readable.
- New photos preserve original bytes and existing keyed-file reuse behavior.
- Refresh tokens and client secrets must never be logged, returned to the browser, or committed.
- Do not change product, order, stock, Shopee, or TikTok authentication.

## Review Focus

- Missing one of the three OAuth variables: fail before Drive calls and before `PHOTOS` writes; test in the OAuth client task.
- OAuth client construction must request Drive access with offline refresh-token support; test returned auth/client wiring.
- Photo code must use OAuth Drive while Sheets still uses service-account Sheets; test client selection/injection.
- Token refresh or Drive API errors must leave `PHOTOS` unchanged; test adapter failure ordering.
- The local token helper must print only the refresh token and never persist credentials in the repository; inspect and test its pure URL/token helpers.

---

### Task 1: Add a testable OAuth Drive client

**Files:**
- Create: `services/google/drive-oauth.js`
- Test: `services/google/drive-oauth.test.js`

**Interfaces:**
- Produces `createOAuthDrive({ clientId, clientSecret, refreshToken }) -> { auth, drive }`.
- Produces `requireOAuthDriveConfig(env = process.env) -> { clientId, clientSecret, refreshToken }`.

- [ ] **Step 1: Write failing tests**
  - Missing client ID, secret, or refresh token throws a clear configuration error naming OAuth Drive configuration.
  - Complete configuration constructs a Google OAuth2 auth object and Drive v3 client; stub `google.auth.OAuth2` and `google.drive` at the module boundary or use dependency injection so no network call occurs.
  - The OAuth client receives the refresh token through `setCredentials({ refresh_token })` and requests the Drive scope.

- [ ] **Step 2: Run focused tests and verify they fail**
  - Run `node --test services/google/drive-oauth.test.js`.
  - Expected: FAIL because the module/functions do not exist.

- [ ] **Step 3: Implement the smallest OAuth client**
  - Use `google.auth.OAuth2(clientId, clientSecret)` and `auth.setCredentials({ refresh_token: refreshToken })`.
  - Construct `google.drive({ version: "v3", auth })`.
  - Validate configuration before constructing clients; do not log values.
  - Keep the Drive scope constant at `https://www.googleapis.com/auth/drive`.

- [ ] **Step 4: Run focused tests and verify they pass**
  - Run `node --test services/google/drive-oauth.test.js`.
  - Expected: all OAuth client tests pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/google/drive-oauth.js services/google/drive-oauth.test.js
  git commit -m "feat(drive): add OAuth client for photo storage"
  ```

### Task 2: Wire OAuth Drive into the authenticated application context

**Files:**
- Modify: `services/license/load.js` or the narrow context builder that currently constructs `googleClient`.
- Modify: `services/license/service.js` only if needed to preserve Sheets service-account construction.
- Modify: `.env.example`.
- Test: extend `services/google/drive-oauth.test.js` or add `services/license/google-context.test.js` with a narrow seam.

**Interfaces:**
- `google.sheets` remains service-account authenticated.
- `google.drive` becomes OAuth-authenticated for photo writes when OAuth config exists.
- `google.folderId` remains the configured folder ID.

- [ ] **Step 1: Write a failing context test**
  - Assert the application context creates Sheets from license credentials and Drive from OAuth env values independently.
  - Assert the OAuth Drive client is not created from the service-account Drive client for photo writes.

- [ ] **Step 2: Run the focused test and verify it fails**
  - Run the relevant focused test.
  - Expected: current context exposes only service-account Drive.

- [ ] **Step 3: Implement context wiring**
  - Keep `createGoogleSheets()` unchanged for Sheets and its existing service-account Drive client compatibility.
  - Construct the OAuth Drive client from `requireOAuthDriveConfig()` and replace only the `drive` property used by the returned application context, or expose a clearly named `photoDrive` property and update the photo adapter to consume it.
  - Prefer `photoDrive` to make ownership explicit; the photo adapter must use `google.photoDrive` and reject if absent.
  - Add the three variable names to `.env.example` with empty values and no secrets.

- [ ] **Step 4: Run focused and existing tests**
  - Run `node --test services/google/drive-oauth.test.js` and the context test.
  - Expected: OAuth context tests pass and existing tests remain green.

- [ ] **Step 5: Commit**
  ```bash
  git add services/license/load.js services/license/service.js services/google/drive-oauth.js .env.example services/google/*.test.js
  git commit -m "feat(auth): wire OAuth Drive for photo uploads"
  ```

### Task 3: Switch the photo adapter to OAuth Drive and preserve failure ordering

**Files:**
- Modify: `services/product/photo-drive.js`
- Modify: `services/product/photo-drive.test.js`

**Interfaces:**
- `storeOriginalPhoto({ google, folderId, key, fileName, mimeType, buffer })` uses `google.photoDrive` for list/create/update/permission calls.

- [ ] **Step 1: Add failing adapter tests**
  - A Google object with both `drive` and `photoDrive` proves only `photoDrive` is called.
  - Missing `photoDrive` rejects with an OAuth Drive configuration error before any Google Drive call.
  - A list/create/permission failure rejects and the caller cannot receive a URL; existing adapter tests continue to cover original bytes, keyed reuse, metadata refresh, public permission, and query escaping.

- [ ] **Step 2: Run focused tests and verify the new tests fail**
  - Run `node --test services/product/photo-drive.test.js`.
  - Expected: current adapter uses `google.drive` and does not require `photoDrive`.

- [ ] **Step 3: Implement the narrow adapter change**
  - Select `const drive = google.photoDrive`; validate it before `files.list`.
  - Replace only adapter Drive calls with `drive`; leave URL generation and Sheet orchestration unchanged.
  - Do not add a service-account fallback.

- [ ] **Step 4: Run focused tests**
  - Run `node --test services/product/photo-drive.test.js`.
  - Expected: all adapter tests pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/product/photo-drive.js services/product/photo-drive.test.js
  git commit -m "fix(photo): use OAuth Drive for original files"
  ```

### Task 4: Add the one-time local OAuth authorization helper

**Files:**
- Create: `scripts/google-drive-oauth.js`
- Create: `scripts/google-drive-oauth.test.js` if pure helper functions are exported.
- Modify: `package.json` only if a script alias is needed.

**Interfaces:**
- `buildAuthorizationUrl({ clientId, redirectUri }) -> string` uses offline access, consent prompt, and Drive scope.
- `exchangeAuthorizationCode({ clientId, clientSecret, code, redirectUri }) -> Promise<{ refreshToken }>`; CLI output prints only the refresh token.

- [ ] **Step 1: Write failing pure-helper tests**
  - Authorization URL contains the Drive scope, `access_type=offline`, `prompt=consent`, client ID, and redirect URI.
  - Token output formatter returns only the refresh token and never includes the client secret or access token.
  - Missing CLI configuration exits with a clear message without writing files.

- [ ] **Step 2: Run focused tests and verify they fail**
  - Run `node --test scripts/google-drive-oauth.test.js`.
  - Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement the local-only helper**
  - Use a loopback redirect URI such as `http://localhost:3000/oauth2callback` and a short-lived local HTTP server, or accept a pasted code if the installed OAuth client does not allow loopback configuration.
  - Read client ID/secret from local environment variables or interactive prompts; never commit a local `.env` or token file.
  - Print authorization URL, wait for callback/code, exchange it, and print `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN=<value>` only.
  - Do not make this file a Vercel route or import it from production code.

- [ ] **Step 4: Run focused tests and inspect secret handling**
  - Run `node --test scripts/google-drive-oauth.test.js`.
  - Run the helper with missing values and verify it exits without creating files.
  - Expected: tests pass and no secret appears in source or logs except the explicit refresh-token output requested for manual Vercel configuration.

- [ ] **Step 5: Commit**
  ```bash
  git add scripts/google-drive-oauth.js scripts/google-drive-oauth.test.js package.json
  git commit -m "chore(drive): add one-time OAuth token helper"
  ```

### Task 5: Production configuration, end-to-end test, and deployment

**Files:**
- No additional production code unless a focused test exposes a wiring issue.

- [ ] **Step 1: Run all tests and syntax checks**
  - Run `node --test`.
  - Run `node --check` on all changed JS files.
  - Run `git diff --check`.
  - Expected: all tests pass with no syntax or whitespace errors.

- [ ] **Step 2: Obtain the OAuth refresh token locally**
  - Configure a Google Cloud OAuth client with Drive API enabled.
  - Run the local helper using the OAuth client ID and secret.
  - Authorize the Google account that owns/edits folder `184Gr1r6Zbu3UR2kB86Etg1q8KDLbT-W_`.
  - Do not paste the token into chat or commit it.

- [ ] **Step 3: Set Vercel Production variables**
  - Add/update `GOOGLE_DRIVE_OAUTH_CLIENT_ID`, `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET`, and `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN` as sensitive Production variables.
  - Keep `GOOGLE_DRIVE_FOLDER_ID=184Gr1r6Zbu3UR2kB86Etg1q8KDLbT-W_`.
  - Do not remove existing service-account variables needed for Sheets.

- [ ] **Step 4: Deploy and verify**
  - Deploy with `vercel --prod --yes`.
  - Verify deployment status is Ready.
  - Perform one small manual photo upload and confirm a Drive file appears in the configured folder and `PHOTOS` receives a Drive URL.
  - Only after the manual test succeeds, mass-upload the Shopee media workbook and verify `mug-hara-200ml-hijau` uses the `Hijau` variation photo.

- [ ] **Step 5: Stop condition**
  - Do not mass-import or claim production success if OAuth authorization, Drive write access, or the small manual upload fails. Report the exact external configuration blocker.

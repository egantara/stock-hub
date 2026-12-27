# OAuth Google Drive Original Photos Design

## Intent

Replace the service-account uploader for product photos with a single Google OAuth account so original photo files are stored using that account's My Drive storage quota. Keep Google Sheets access, existing product workflows, and old photo references unchanged.

## Selected approach

Use one OAuth refresh token for the Google account that owns or edits the product-photo folder. A one-time local authorization flow obtains the refresh token. Production stores the OAuth client ID, client secret, and refresh token as Vercel environment variables. Each photo write creates an OAuth-authenticated Drive client from the refresh token.

This is the selected single-account approach because Stock Hub currently operates as one shared application/operator and does not need per-user Google Drive ownership.

## Alternatives considered

### Shared Drive

Not suitable for the current personal Gmail folder and may require Google Workspace. It also changes the storage location and ownership model.

### Per-user OAuth connection

Supports multiple Google accounts but requires a UI, callback route, token storage per user, account lifecycle handling, and more security surface than this deployment needs.

## Goals

- Upload original manual and mass-import photo bytes to the existing folder:
  `184Gr1r6Zbu3UR2kB86Etg1q8KDLbT-W_`.
- Use the OAuth account's My Drive quota rather than the service account's unavailable quota.
- Keep Google Sheets authentication on the current service account.
- Keep `PHOTOS` URL storage, Drive file reuse, twin SKU propagation, and `PRODUCTS.FOTO` synchronization.
- Keep old base64 and existing HTTPS/Drive photo references readable.
- Make missing or invalid OAuth configuration fail clearly before changing `PHOTOS`.

## Non-goals

- Do not add a Google login button to the application.
- Do not support multiple Drive accounts in this change.
- Do not migrate old base64 photos automatically.
- Do not change product, order, stock, Shopee, or TikTok authentication.
- Do not expose client secrets or refresh tokens in logs, responses, or browser code.

## Configuration contract

Production environment variables:

```text
GOOGLE_DRIVE_OAUTH_CLIENT_ID
GOOGLE_DRIVE_OAUTH_CLIENT_SECRET
GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN
GOOGLE_DRIVE_FOLDER_ID=184Gr1r6Zbu3UR2kB86Etg1q8KDLbT-W_
```

The OAuth Google account must own the folder or have Editor access. The folder/files must be readable by the browser according to the existing public-link requirement. The OAuth client must be configured in Google Cloud with the Drive API enabled and an installed-app or equivalent offline OAuth client.

The existing service-account variables remain required for Google Sheets and are not replaced.

## Authorization flow

A local one-time script performs the authorization:

1. Read `GOOGLE_DRIVE_OAUTH_CLIENT_ID` and `GOOGLE_DRIVE_OAUTH_CLIENT_SECRET` from a local environment or prompt.
2. Generate a Google authorization URL with Drive scope and offline access.
3. Open/copy the URL for the user to authorize the Google account that owns the folder.
4. Accept the returned authorization code.
5. Exchange the code for tokens and print only the refresh token to the local terminal.
6. Add the refresh token and OAuth client values to Vercel Production as sensitive variables.

The refresh token is never committed and never sent to the browser.

## Runtime architecture

- Add `services/google/drive-oauth.js` to construct a Drive v3 client using `google.auth.OAuth2` and the refresh token.
- Extend the authenticated Google context with an OAuth Drive client or create it lazily in the photo adapter.
- Keep `google.sheets` on the current service-account client.
- Change `storeOriginalPhoto()` to use the OAuth Drive client for `files.list`, `files.create/update`, and permissions operations.
- Preserve stable `appProperties.photoKey` reuse and original bytes.
- Do not use the service-account `google.drive` for photo writes when OAuth configuration is present.
- If OAuth variables are absent, reject new photo writes with a configuration error instead of falling back to the service account, because fallback recreates the quota failure.

## Compatibility and rollback

### Expand

Add OAuth configuration and client construction while preserving all existing Sheet and photo read behavior. Existing `PHOTOS` rows are untouched.

### Verify

Test OAuth client construction with stubs, missing configuration, Drive adapter client selection, manual upload orchestration, media import orchestration, and legacy photo URL resolution.

Then perform one production manual test with a small image before mass import.

### Rollback

Remove or disable the OAuth environment variables and redeploy the previous application version. No photo data is deleted. Existing Drive URLs and base64 values remain readable. The previous service-account photo writer is not an acceptable production fallback because it cannot create files in personal My Drive; rollback means restoring the prior deployment/configuration intentionally.

## Failure handling

- Missing client ID, client secret, or refresh token fails before Drive API calls.
- OAuth token refresh failures are surfaced as an upload error and do not update `PHOTOS`.
- Drive permission failures are surfaced; the Sheet URL is written only after Drive storage succeeds.
- Secrets are not logged. Error messages may include the provider error category but not token values.

## Files expected to change

- `services/google/drive-oauth.js` (new): OAuth Drive client construction and configuration validation.
- `services/google/auth.js` or the authenticated context builder: retain Sheets client and attach OAuth Drive client without changing Sheet auth.
- `services/product/photo-drive.js`: select OAuth Drive client for original photo writes and preserve keyed file/permission behavior.
- `services/product/photo.js` and `services/product/photo-file.js`: continue using the photo adapter; only adjust dependency injection if required.
- `scripts/google-drive-oauth.js` (new): one-time local refresh-token helper; never deployed as a public route.
- `.env.example`: document variable names without values.
- Focused tests for missing config, OAuth client construction, client selection, and existing photo storage behavior.

## Acceptance criteria

- A local OAuth authorization produces a refresh token for the intended Google account.
- Production photo upload uses OAuth Drive, not service-account Drive.
- A small manual image creates a file in the configured personal Drive folder and writes its Drive URL to `PHOTOS`.
- Re-upload updates/reuses the keyed file.
- Mass Upload Product stores original downloaded bytes without one-by-one Drive uploads.
- `mug-hara-200ml-hijau` maps to the `Hijau` variation image after re-import.
- Existing base64 photos continue to display.
- Missing OAuth configuration produces a clear error and does not write `PHOTOS`.
- Full tests pass before deployment.

# Google Drive Original Product Photos Design

## Intent

Store newly uploaded product photos as original files in a dedicated public-read Google Drive folder, while keeping Google Sheets as the SKU-to-photo reference. Users continue uploading photos through the existing web UI or the existing Upload Product media CSV/XLSX flow; no manual one-by-one upload in Google Drive is required.

## Goals

- Preserve the original image bytes for every new manual or mass-import photo.
- Store a Drive view URL in `PHOTOS`, associated with the SKU.
- Reuse and replace the existing Drive file for the same SKU where possible instead of creating an unbounded duplicate set.
- Keep the existing Upload Product workflow: upload one media file and let the server download, map, and store all photos.
- Keep old base64 `PHOTOS` values readable during migration.
- Continue applying one uploaded photo to twin SKUs sharing a Shopee or TikTok product ID.
- Keep `PRODUCTS.FOTO` as the `Ada` / `Tidak ada` indicator.

## Non-goals

- Do not migrate existing base64 photos automatically.
- Do not delete old base64 values or Drive files implicitly.
- Do not change product, order, stock, Shopee sync, or TikTok sync behavior outside the photo storage path.
- Do not add a separate manual Drive-management screen.
- Do not upscale images or invent missing detail. “Original” means the bytes downloaded from the source URL or selected by the user.

## Constraints

- New photos are stored in the configured Google Drive folder.
- The folder and its files must be readable by anyone with the link so the existing browser `<img>` rendering can load them without authentication. This intentionally makes uploaded originals public to anyone who obtains the URL; private/proxied delivery is outside this design.
- Existing Google Sheets and PHOTOS data must remain readable during rollout.
- The existing 12 MB upload/download safety limit remains in effect unless a separate requirement changes it.
- Google Drive API access uses the existing service-account client and `drive.file` scope.
- A missing Drive folder configuration must fail explicitly for new photo writes; it must not silently fall back to base64 storage.

## Current behavior

- Manual photo upload resizes in the browser to 160px and about 15 KB, then stores a base64 data URL in `PHOTOS!B`.
- Media import downloads each URL, resizes with `sharp` to 160px, compresses to about 15 KB, and stores base64 in `PHOTOS!B`.
- `PRODUCTS.FOTO` is only an indicator and is synchronized from non-empty `PHOTOS` values.
- Product/search/dashboard reads already accept data URLs, HTTPS URLs, and Google Drive identifiers.
- `createGoogleSheets()` already exposes a Drive client and has a `folderId` field, but the authenticated client construction does not consistently pass the client folder ID through.

## Chosen approach

### Approach A: Increase base64 dimensions in Google Sheets

Rejected. It preserves the current storage model but still loses original bytes, consumes Google Sheets cell capacity, and makes the sheet heavier.

### Approach B: Store original files in Google Drive and URLs in PHOTOS (chosen)

The server uploads the selected/downloaded original buffer to the configured Drive folder, applies an `anyone:reader` permission to the created file, and writes a stable Drive view URL to `PHOTOS!B`. Existing reads continue to support base64 values. This preserves the current user workflow while moving new binary storage to Drive.

### Approach C: Add object storage

Rejected for this change. It would provide good image delivery, but introduces a new provider, credentials, billing, and operational surface when the project already has Google Drive access.

## Storage contract

`PHOTOS` remains compatible with its current two-column shape:

| Column A | Column B |
|---|---|
| `SKU` | `FOTO` |

For new photos, `FOTO` contains a Drive URL in this form:

```text
https://drive.google.com/uc?export=view&id=<file-id>
```

Existing values remain valid:

- `data:image/...;base64,...` values continue to render.
- Existing HTTPS URLs continue to render.
- Existing Drive IDs/URLs continue to resolve through `resolvePhotoUrl()`.

The file itself remains the original uploaded/downloaded bytes. The URL is only the browser reference; it does not replace the original file.

## Write flow

### Manual photo upload

1. The existing SKU camera action sends the selected original file to `POST /api/web?route=photo` without browser resizing.
2. The server validates the image signature and the existing 12 MB request limit.
3. The server finds or creates the Drive file in the configured folder.
4. The server updates the file content on a matching existing SKU file where possible; otherwise it creates a new file.
5. The server sets or verifies `anyone:reader` permission and builds the Drive view URL.
6. The same URL is written to `PHOTOS!B` for the selected SKU and all twin SKUs.
7. `PRODUCTS.FOTO` is synchronized for those SKUs.

### Mass media import

1. The existing Upload Product route detects the Shopee media CSV/XLSX exactly as today.
2. It maps variation URLs to SKUs, with gallery fallback exactly as today.
3. For each unique source URL, it downloads the original bytes without `sharp` resizing or JPEG recompression.
4. It uploads/reuses one Drive file for that image and assigns its URL to every SKU mapped to that source URL.
5. It updates/appends `PHOTOS` rows and synchronizes `PRODUCTS.FOTO` exactly as today.
6. The response summary continues to report imported URLs, updated SKUs, variation mappings, gallery fallbacks, not-found products, and failed downloads.

## Idempotency and duplicate handling

- Mass import deduplicates identical source URLs before downloading, as it does today.
- A Drive file is identified by a stable photo key recorded by the application, derived from the source URL for media imports or the target SKU for direct uploads.
- Repeating the same media import updates/reuses the existing Drive file rather than creating a new file for every run.
- Re-uploading a direct SKU photo replaces the existing file for that SKU where the file is owned by the application folder.
- Existing files that cannot be found or updated are not deleted; a replacement file is created and the Sheet URL is updated.
- Failed Drive writes do not update `PHOTOS`; the response exposes the failure so the user can retry.

## Configuration and permissions

- The authenticated client context must pass `license.google.folderId` into `createGoogleSheets()`.
- The configured folder ID is required for new photo writes.
- The service account must have write access to the folder.
- The implementation creates/updates file-level `anyone:reader` permission so browser image rendering works without credentials.
- The implementation must not make the entire Google Drive public; only the configured photo files/folder are exposed.

## Compatibility and rollback

### Expand

Add Drive writes and Drive URL reads while preserving base64 reads. Existing `PHOTOS` rows remain untouched.

### Verify

Test manual upload, mass import, repeated import, twin SKU propagation, Drive URL rendering, and old base64 rendering before changing any existing data.

### Rollback

If Drive writes fail, retain existing `PHOTOS` rows and report the error. A deployment rollback restores the previous base64 writer; old base64 photos remain readable. No automatic destructive migration is performed.

### Contract

There is no automatic contraction in this change. A separate, explicitly approved migration may later copy old base64 photos to Drive and remove obsolete values.

## Files and responsibilities

- `services/product/photo-drive.js` (new): Drive file upload/update, public permission, stable URL, and photo-key helpers.
- `services/google/auth.js`: preserve/validate Drive client and folder ID context.
- `services/auth/middleware.js`: pass each client’s configured Drive folder ID into the Google client.
- `services/product/photo.js`: route new photo writes through Drive, keep old value resolution, and retain twin-SKU plus FOTO sync behavior.
- `services/product/photo-file.js`: store original downloaded media buffers in Drive instead of compressed base64.
- `api/web.js`: keep route contracts; ensure the authenticated Google context has the Drive folder available.
- `public/index.html`: stop resizing direct uploads before sending them; keep existing controls and status behavior.
- `services/product/photo-drive.test.js` (new): fake-Drive tests for create/update, permission, URL, and failure behavior.
- `services/product/photo-file.test.js` (new or existing test file if introduced during implementation): media mapping tests proving `Hijau` selects the variation URL and that original bytes reach the Drive writer.

## Acceptance criteria

- Uploading one local image from a product card stores the original file in the configured Drive folder and puts a Drive URL in `PHOTOS`.
- Uploading the existing Shopee media XLSX once stores all successfully downloaded source images in Drive without one-by-one manual Drive uploads.
- `mug-hara-200ml-hijau` with `VARIASI = Hijau` receives the `Hijau` variation image URL, not the first gallery image.
- Repeating the same upload does not create an unbounded duplicate file set for the same photo key.
- Existing base64 photos still display.
- `PRODUCTS.FOTO` still synchronizes to `Ada` / `Tidak ada`.
- All focused tests and the full repository test suite pass.

# Google Drive Original Product Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store new product photos as original files in a configured public-read Google Drive folder while keeping the existing Upload Product workflow and legacy base64 photos readable.

**Architecture:** Add a small Drive photo adapter that creates or updates files in the configured folder, grants file-level `anyone:reader` access, and returns a stable Drive view URL. Manual uploads and mass media imports call this adapter; `PHOTOS` continues to map SKU to a photo reference, and readers remain backward-compatible with base64/HTTP/Drive values.

**Tech Stack:** Node.js ESM, `googleapis` Drive v3, `xlsx`, `axios`, `sharp` only for validation/metadata-free source handling, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-27-google-drive-original-product-photos-design.md`

## Global Constraints

- New photo writes require the configured Google Drive folder; never silently fall back to base64.
- Existing `PHOTOS` base64/HTTP/Drive values remain readable and are not migrated or deleted automatically.
- Existing Upload Product media mapping, variation matching, twin-SKU propagation, and `PRODUCTS.FOTO` synchronization remain intact.
- Store original bytes for new photos; do not resize or recompress them.
- Preserve the existing 12 MB request/download safety limit.
- Do not modify order, stock, marketplace sync, or unrelated menus.

## Review Focus

- Missing folder configuration: new writes fail clearly without changing `PHOTOS`; test in Drive adapter and manual/media write paths.
- Existing base64 `PHOTOS` value: dashboard/search still render it; test `resolvePhotoUrl()` compatibility.
- Repeated same-key upload: Drive file is updated/reused instead of duplicated; test create/update behavior.
- Shared source URL/twin SKUs: one Drive file URL is applied to every mapped SKU; test media mapping and write plan.
- Google Drive permission/API failure: no Sheet URL is written after a failed Drive write; test adapter rejection and caller ordering.

---

### Task 1: Add a testable Google Drive photo adapter

**Files:**
- Create: `services/product/photo-drive.js`
- Test: `services/product/photo-drive.test.js`

**Interfaces:**
- Consumes: `{ google, folderId, key, fileName, mimeType, buffer }`.
- Produces: `storeOriginalPhoto({ google, folderId, key, fileName, mimeType, buffer }) -> Promise<{ fileId, url }>` and `photoFileName({ sku, extension }) -> string`.

- [ ] **Step 1: Write failing tests**
  - Test `photoFileName()` produces a safe SKU-based filename.
  - Test a missing `folderId` rejects with a configuration error before calling Drive.
  - Test a new file calls `drive.files.create` with the folder parent and original `Buffer` media, then calls `permissions.create`, and returns `https://drive.google.com/uc?export=view&id=...`.
  - Test an existing file found by the stable key is updated with `drive.files.update` and does not call `files.create`.
  - Test Drive failure rejects and exposes the original error.

- [ ] **Step 2: Run the adapter test and verify it fails**
  - Run: `node --test services/product/photo-drive.test.js`
  - Expected: FAIL because the adapter does not exist.

- [ ] **Step 3: Implement the adapter**
  - Use `google.drive.files.list` with a query scoped to `folderId`, non-trashed files, and an application-owned key stored in `appProperties.photoKey`.
  - Create with `drive.files.create({ requestBody: { name, parents: [folderId], mimeType, appProperties: { photoKey: key } }, media: { mimeType, body: Readable.from(buffer) }, fields: "id" })` when no existing file is found.
  - Update existing content with `drive.files.update({ fileId, media: { mimeType, body: Readable.from(buffer) }, fields: "id" })`.
  - Call `drive.permissions.create({ fileId, requestBody: { type: "anyone", role: "reader" }, fields: "id" })` for new and updated files; tolerate an already-existing permission only when Drive reports that exact condition.
  - Return a Drive view URL based on the file ID.
  - Do not delete or modify files outside the configured folder.

- [ ] **Step 4: Run the adapter test and verify it passes**
  - Run: `node --test services/product/photo-drive.test.js`
  - Expected: all adapter tests pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/product/photo-drive.js services/product/photo-drive.test.js
  git commit -m "feat(photo): add Google Drive original photo storage"
  ```

### Task 2: Pass the configured Drive folder to authenticated client contexts

**Files:**
- Modify: `services/auth/middleware.js:105-123`
- Modify: `services/license/google.js` if needed for the existing constructor contract
- Test: extend `services/product/photo-drive.test.js` only if a focused auth seam is available; otherwise verify by code inspection and full tests.

**Interfaces:**
- Consumes: `license.google.folderId` from `buildContext()`.
- Produces: `google.folderId` available to photo writers for each authenticated client.

- [ ] **Step 1: Inspect and add the smallest focused assertion available**
  - Pin that the client Google context passes `folderId` into `createGoogleSheets()` without changing credentials or sheet ID behavior.

- [ ] **Step 2: Run the focused assertion and verify it fails**
  - Run the relevant Node test command.
  - Expected: the assertion fails because middleware currently omits `folderId`.

- [ ] **Step 3: Pass `folderId: license.google.folderId` into `createGoogleSheets()`**
  - Do not alter license loading or unrelated Google clients.

- [ ] **Step 4: Run focused tests and verify they pass**
  - Run: `node --test`
  - Expected: existing tests remain green.

- [ ] **Step 5: Commit**
  ```bash
  git add services/auth/middleware.js
  git commit -m "fix(auth): pass client Drive folder to Google context"
  ```

### Task 3: Move direct SKU photo uploads to Drive while preserving twin-SKU sync

**Files:**
- Modify: `services/product/photo.js:172-260`
- Modify: `public/index.html:2193-2248`
- Test: `services/product/photo-drive.test.js` or a new focused test for the write orchestration.

**Interfaces:**
- Consumes: `storeOriginalPhoto()` from Task 1 and `google.folderId` from Task 2.
- Produces: `uploadProductPhoto()` returns `{ sku, url, twins, user }`, with `url` now a Drive URL.

- [ ] **Step 1: Write failing tests**
  - Test a direct upload calls Drive with the original buffer/mime and only writes the returned URL to `PHOTOS`.
  - Test a missing folder fails before `batchUpdate`/`appendRows`.
  - Test twin SKUs receive the same Drive URL and `syncProductFotoColumn` still runs.

- [ ] **Step 2: Run tests to verify they fail**
  - Run the focused test file.
  - Expected: current implementation writes a base64 data URL and does not call Drive.

- [ ] **Step 3: Implement the minimal change**
  - Remove the client-side `resizeImage()` call from the direct upload path; append the original `File` to `FormData`.
  - Keep the existing MIME and size validation server-side; pass the original buffer to `storeOriginalPhoto()`.
  - Use a stable key such as `sku:<cleanSku>` and the original file MIME/extension to name/update the Drive file.
  - Write the returned Drive URL to every twin SKU row, then sync `PRODUCTS.FOTO`.
  - Keep response shape and UI status text compatible.

- [ ] **Step 4: Run focused tests and full tests**
  - Run: `node --test services/product/photo-drive.test.js`
  - Run: `node --test`
  - Expected: all pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/product/photo.js public/index.html services/product/photo-drive.test.js
  git commit -m "feat(photo): store direct uploads in Drive"
  ```

### Task 4: Move mass media imports to Drive without changing mapping

**Files:**
- Modify: `services/product/photo-file.js:315-356,377-587`
- Test: create/extend `services/product/photo-file.test.js`

**Interfaces:**
- Consumes: existing `parseMediaRows()`, `findVariationUrl()`, `findTwinSkus()`, and `storeOriginalPhoto()`.
- Produces: existing `processMediaFile()` summary shape, with `PHOTOS` values as Drive URLs.

- [ ] **Step 1: Write failing regression tests**
  - Use the attached media workbook shape to prove `Hijau` maps to the variation URL, not `ps_item_image.1`.
  - Test that one source URL is downloaded once and its original buffer is passed to Drive storage without `sharp` recompression.
  - Test that Drive failure prevents the corresponding `PHOTOS` write and appears in the failure result/error.

- [ ] **Step 2: Run tests to verify they fail**
  - Run: `node --test services/product/photo-file.test.js`
  - Expected: current code compresses to a data URL and stores it directly.

- [ ] **Step 3: Implement the minimal change**
  - Change `fetchImageDataUrl()` into a function that downloads and validates the original buffer/mime, retaining timeout and 10 MB limits.
  - Keep URL deduplication and concurrency of four downloads.
  - Store each unique source URL through `storeOriginalPhoto()` using a stable key such as `media:<sha256(url)>`; preserve the source extension from the MIME type for the filename.
  - Build `photoBySku` from Drive URLs, then retain existing PHOTOS update/append and FOTO sync behavior.
  - Keep summary counters and not-found/failed reporting.

- [ ] **Step 4: Run focused and full tests**
  - Run: `node --test services/product/photo-file.test.js services/product/photo-drive.test.js`
  - Run: `node --test`
  - Expected: all pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/product/photo-file.js services/product/photo-file.test.js
  git commit -m "feat(photo): store media imports as original Drive files"
  ```

### Task 5: Preserve and verify photo URL compatibility

**Files:**
- Modify: `services/product/photo.js` only if needed
- Test: `services/product/photo-drive.test.js` or a focused photo test

**Interfaces:**
- Consumes: `PHOTOS.FOTO` values in base64, HTTPS, Drive-ID, and new Drive URL forms.
- Produces: `resolvePhotoUrl()` returns renderable values without changing existing data.

- [ ] **Step 1: Write failing compatibility tests**
  - Test existing base64 values remain unchanged.
  - Test new `https://drive.google.com/uc?export=view&id=...` values remain unchanged.
  - Test bare Drive IDs and `/d/<id>` URLs still resolve to a thumbnail URL.

- [ ] **Step 2: Run tests to verify they fail only if a compatibility gap exists**
  - Run the focused photo tests.

- [ ] **Step 3: Implement only required resolver compatibility**
  - Preserve the current resolver behavior; add only a narrow pattern if the new URL form is not already accepted.

- [ ] **Step 4: Run the focused tests**
  - Run: `node --test services/product/photo-drive.test.js`
  - Expected: all URL compatibility tests pass.

- [ ] **Step 5: Commit**
  ```bash
  git add services/product/photo.js services/product/photo-drive.test.js
  git commit -m "test(photo): preserve legacy photo references"
  ```

### Task 6: Final verification and deployment readiness

**Files:**
- No new production files; inspect all changed files and docs.

- [ ] **Step 1: Run formatting/diff checks**
  - Run: `git diff --check`
  - Expected: no whitespace errors.

- [ ] **Step 2: Run the full test suite**
  - Run: `node --test`
  - Expected: all tests pass.

- [ ] **Step 3: Review the final diff and status**
  - Run: `git diff HEAD~5..HEAD --stat` and `git status --short`.
  - Confirm no native-host, ZIP/XPI, documentation artifact, order, stock, or unrelated menu changes are staged.

- [ ] **Step 4: Verify required deployment configuration**
  - Confirm the production license/client has a valid `GOOGLE_DRIVE_FOLDER_ID` or `GOOGLE_DRIVE_FOLDER_ID` license field and that the target folder is writable by the service account.
  - Do not deploy if the folder is absent; report the exact configuration requirement.

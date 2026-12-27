# Factory Order Modal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a separate Factory Order modal that lets users manually select SKUs and download a photo-equipped factory-order workbook, while expanding web Activity details.

**Architecture:** Reuse the existing authenticated `/products` data source and existing Drive-photo loader/crop utilities. Add a server-side factory-order workbook builder and POST download endpoint that validates selected SKUs against the store. Keep factory-order selection state separate from Multi SKU state. Expand activity normalization/rendering without changing existing LOG/FILE_LOG storage.

**Tech Stack:** Node.js ESM, ExcelJS, sharp, axios, native `node:test`, inline HTML/CSS/JavaScript.

**Spec:** `docs/superpowers/specs/2026-12-27-factory-order-modal-design.md`

## Global Constraints

- The modal is separate from Multi SKU.
- Factory sheet columns are exactly `FOTO, SKU, NAMA, VARIASI, STOK SEKARANG, QTY PESAN, CATATAN`.
- Qty Pesan starts empty and must be a non-negative integer.
- Server validates selected SKUs against PRODUCTS.
- Photos are cropped only in temporary workbook copies; PHOTOS and Drive originals are unchanged.
- Crop failure falls back to the original downloaded image.
- SKU without a photo remains in the workbook without an image.
- No factory-order history is stored in this phase.
- No OAuth credentials are returned to the browser.

## Review Focus

- A request containing an unknown SKU must be rejected rather than exported.
- A negative, fractional, or non-numeric quantity must be rejected.
- A selected SKU with no photo must still appear as a workbook row.
- A Drive photo with outer whitespace/logo must be cropped without modifying the source.
- A failed photo download must not fail the entire workbook.

---

### Task 1: Factory-order data validation and workbook generation

**Files:**
- Create: `services/stock/factory-order.js`
- Create: `services/stock/factory-order.test.js`
- Modify: `services/stock/template.js` only if shared crop helper extraction is needed

**Interfaces:**
- Produces `validateFactoryOrderItems({ items, store }) -> normalized items`.
- Produces `buildFactoryOrderTemplate({ google, items }) -> Promise<Buffer>`.
- Uses existing `loadStore`, `loadPhotoMap`, `loadTemplatePhoto`, and photo lookup normalization.

- [ ] **Step 1: Write failing tests** for unknown SKU rejection, invalid quantity rejection, and normalized valid items; test workbook rows include selected SKU with and without photo.
- [ ] **Step 2: Run `node --test services/stock/factory-order.test.js` and confirm expected failures.**
- [ ] **Step 3: Implement validation and workbook generation.** Use ExcelJS columns exactly from the spec. Use the existing photo download path and add an object-bound crop helper using `sharp` with a small safe margin; use the original buffer when crop detection fails. Do not update Drive or Sheets.
- [ ] **Step 4: Run the focused tests and confirm they pass.**
- [ ] **Step 5: Run `node --check services/stock/factory-order.js`.**

### Task 2: Authenticated factory-order download endpoint

**Files:**
- Modify: `api/web.js`
- Create or modify: `api/web.test.js` only if an existing endpoint test pattern exists

**Interfaces:**
- Consumes `validateFactoryOrderItems` and `buildFactoryOrderTemplate`.
- Adds `POST /api/web?route=factory-order` using the existing authenticated request path.
- Request body: `{ items: [{ sku, qty, note }] }`.
- Response: XLSX bytes with `Content-Disposition: attachment; filename="factory-order.xlsx"`.

- [ ] **Step 1: Add a failing route/validation test if the current API test harness supports direct handler tests; otherwise test the exported validation contract from Task 1 and inspect route wiring.**
- [ ] **Step 2: Run the focused test and confirm it fails for the missing route.**
- [ ] **Step 3: Add the import, route handler, JSON body parsing using the existing parser, auth context, `runTask`, and workbook response headers. Return a clear 400 error for invalid payloads.
- [ ] **Step 4: Run focused tests and syntax-check `api/web.js`.**

### Task 3: Separate Factory Order modal and download UI

**Files:**
- Modify: `public/index.html`

**Interfaces:**
- Uses existing `api()` and `authHeaders()` helpers.
- Calls `GET /api/web?route=products` for product data.
- Calls `POST /api/web?route=factory-order` with selected `{ sku, qty, note }`.

- [ ] **Step 1: Add the modal markup, navigation/quick-action trigger, selected-list elements, and accessible labels.**
- [ ] **Step 2: Add UI behavior for search, selection, qty/note inputs, empty/loading/error states, and download response. Keep state separate from Multi SKU.
- [ ] **Step 3: Add a focused static check for the route and required column labels if no browser test harness exists.**
- [ ] **Step 4: Syntax-check the inline script by extracting/checking if practical and run the full test suite.**

### Task 4: Activity detail expansion

**Files:**
- Modify: `api/web.js`
- Modify: `public/index.html`
- Create: `api/activity.test.js` if helper extraction is useful

**Interfaces:**
- Activity rows continue to come from LOG and FILE_LOG.
- Activity details expose command, marketplace, user, time, status, SKU, qty, and error/reason fields when present.

- [ ] **Step 1: Add a failing test for normalizing activity error/reason and preserving SKU/qty detail.**
- [ ] **Step 2: Run the focused test and confirm failure.**
- [ ] **Step 3: Extend normalization and rendering so dashboard and View All show expandable full item details, status, and error text without inventing data.**
- [ ] **Step 4: Run focused tests and the full suite.**

### Task 5: Final verification, review, GitHub push, and Vercel deploy

**Files:**
- No additional production files expected.

- [ ] **Step 1: Run `npm test`, syntax checks, and `git diff --check`.**
- [ ] **Step 2: Review the diff and ensure unrelated generated files are not added to the feature commit.**
- [ ] **Step 3: Commit the feature with a Conventional Commit message.**
- [ ] **Step 4: Push the current branch to GitHub.**
- [ ] **Step 5: Deploy with `vercel --prod --yes`.**
- [ ] **Step 6: Verify the deployment is Ready and the production URL responds HTTP 200.**

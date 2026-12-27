import XLSX from "xlsx";

import axios from "axios";


import {
  ValidationError,
  BusinessError
}
from "../errors/index.js";

import {
  requireUser
}
from "../utils/require-user.js";

import {
  loadStore
}
from "../google/store.js";

import {
  batchUpdate,
  appendRows
}
from "../google/google-sheet.js";

import {
  findProduct
}
from "./service.js";

import {
  assertPhotoWriteReady,
  photoFileName,
  photoKeyForSourceUrl,
  storeOriginalPhoto
}
from "./photo-drive.js";

import {
  ensurePhotoSheet,
  sniffImageMime,
  findTwinSkus,
  PHOTO_SHEET,
  syncProductFotoColumn
}
from "./photo.js";

//
// Import foto massal dari file media marketplace (CSV/XLSX Shopee).
// Kunci file: et_title_product_id (ID Shopee) atau et_title_parent_sku.
// Foto utama: kolom et_title_option_image.N_for_variation.M (foto per opsi
// variasi), dipetakan ke SKU kembar yang VARIASI-nya cocok dengan nama opsi.
// Kalau SKU tidak cocok / baris tidak punya foto variasi, dipakai galeri
// ps_item_image.N sebagai cadangan. Foto sampul TIDAK dipakai.
// Foto diunduh dalam byte asli lalu disimpan sebagai file Drive untuk semua
// SKU kembar (satu batch update URL).
//

const DOWNLOAD_LIMIT_BYTES = 12 * 1024 * 1024;

const DOWNLOAD_TIMEOUT_MS = 20000;

const DOWNLOAD_CONCURRENCY = 4;

const UPDATE_CHUNK = 100;

function cellText(value) {
  return String(value ?? "").trim();
}

function findHeaderRow(grid) {
  const last = Math.min(grid.length, 15);

  for (let index = 0; index < last; index++) {
    const labels = (grid[index] || []).map(cellText);

    const hasId = labels.some(label =>
      /^et_title_product_id$/i.test(label) ||
      /^kode produk$/i.test(label)
    );

    const hasCover = labels.some(label =>
      /^ps_item_cover_image$/i.test(label) ||
      /^foto sampul$/i.test(label)
    );

    if (hasId && hasCover) {
      return {
        index,
        labels
      };
    }
  }

  return null;
}

function columnIndexes(labels) {
  const find = predicate => labels.findIndex(predicate);

  const id = find(label =>
    /^et_title_product_id$/i.test(label) ||
    /^kode produk$/i.test(label)
  );

  const sku = find(label =>
    /^et_title_parent_sku$/i.test(label) ||
    /^sku induk$/i.test(label)
  );

  const gallery = [];

  labels.forEach((label, index) => {
    const match = /^ps_item_image\.(\d+)$/i.exec(label);

    if (match) {
      gallery.push({
        index,
        order: Number(match[1])
      });
    }
  });

  gallery.sort((a, b) => a.order - b.order);

  const variations = [];

  labels.forEach((label, index) => {
    const match = /^et_title_option_image_(\d+)_for_variation_(\d+)$/i.exec(label);

    if (!match) {
      return;
    }

    const nameIndex = labels.findIndex(other =>
      new RegExp(`^et_title_option_${match[1]}_for_variation_${match[2]}$`, "i").test(other)
    );

    if (nameIndex < 0) {
      return;
    }

    variations.push({
      imageIndex: index,
      nameIndex
    });
  });

  return {
    id,
    sku,
    gallery: gallery.map(item => item.index),
    variations
  };
}

//
// Deteksi file media: punya kolom ps_item_cover_image / Foto Sampul
// tetapi TANPA et_title_variation_sku (ciri file product Shopee).
// Dua jenis file ini bisa dibedakan dari header saja.
//
export function isMediaFile(filePath) {
  try {
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    if (!sheet) {
      return false;
    }

    const grid = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      blankrows: false
    });

    const header = findHeaderRow(grid);

    if (!header) {
      return false;
    }

    const hasVariationSku = header.labels.some(label =>
      /^et_title_variation_sku$/i.test(label)
    );

    return !hasVariationSku;
  } catch {
    return false;
  }
}

export function parseMediaRows(filePath) {
  const workbook = XLSX.readFile(filePath);

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  if (!sheet) {
    throw new ValidationError("File tidak memiliki lembar data.");
  }

  const grid = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    blankrows: false
  });

  const header = findHeaderRow(grid);

  if (!header) {
    throw new ValidationError(
      "Kolom ID produk / foto tidak ditemukan. Pastikan file adalah export media (CSV/XLSX) dari marketplace."
    );
  }

  const columns = columnIndexes(header.labels);

  if (columns.id < 0 && columns.sku < 0) {
    throw new ValidationError("Kolom ID produk / SKU induk tidak ditemukan.");
  }

  const rows = [];
  const seen = new Set();

  for (let index = header.index + 1; index < grid.length; index++) {
    const line = grid[index] || [];

    const productId = columns.id >= 0 ? cellText(line[columns.id]) : "";
    const parentSku = columns.sku >= 0 ? cellText(line[columns.sku]) : "";

    if (!/^\d+$/.test(productId) && !parentSku) {
      continue;
    }

    const variations = columns.variations
      .map(column => ({
        name: column.nameIndex >= 0 ? cellText(line[column.nameIndex]) : "",
        url: cellText(line[column.imageIndex])
      }))
      .filter(item => /^https:\/\//i.test(item.url));

    const galleryUrls = [];

    for (const galleryIndex of columns.gallery) {
      const candidate = cellText(line[galleryIndex]);

      if (/^https:\/\//i.test(candidate)) {
        galleryUrls.push(candidate);
      }
    }

    if (!variations.length && !galleryUrls.length) {
      continue;
    }

    const key = productId || parentSku;

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);

    rows.push({
      productId,
      parentSku,
      variations,
      galleryUrls
    });
  }

  return rows;
}

function normalizeVariationText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

//
// Cocokkan VARIASI SKU (PRODUCTS) dengan nama opsi variasi dari file media.
// Bandingkan persis dulu, lalu substring (min. 3 karakter) dua arah.
//
export function findVariationUrl(variasiValue, variations) {
  const target = normalizeVariationText(variasiValue);

  if (!target || !variations.length) {
    return "";
  }

  let substringHit = "";

  for (const variation of variations) {
    const option = normalizeVariationText(variation.name);

    if (!option) {
      continue;
    }

    if (option === target) {
      return variation.url;
    }

    if (
      !substringHit &&
      ((option.length >= 3 && target.includes(option)) ||
        (target.length >= 3 && option.includes(target)))
    ) {
      substringHit = variation.url;
    }
  }

  return substringHit;
}

async function fetchOriginalImage(url) {
  const response = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: DOWNLOAD_TIMEOUT_MS,
    maxContentLength: DOWNLOAD_LIMIT_BYTES,
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; stock-hub/1.0)"
    }
  });

  const buffer = Buffer.from(response.data);
  const mimeType = sniffImageMime(buffer);

  if (!mimeType) {
    throw new BusinessError("Respons bukan gambar yang valid.");
  }

  return { buffer, mimeType };
}

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  const runners = Array.from({
    length: Math.max(1, Math.min(limit, items.length))
  }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });

  await Promise.all(runners);

  return results;
}

export async function processMediaFile({
  google,
  filePath,
  user
}) {
  requireUser(user);

  const mediaRows = parseMediaRows(filePath);

  if (!mediaRows.length) {
    throw new ValidationError(
      "File tidak berisi baris media yang valid (perlu ID produk + link foto https)."
    );
  }

  assertPhotoWriteReady({
    folderId: google.folderId,
    google
  });

  const store = await loadStore({ google });

  const productsByShopeeId = new Map();

  for (const product of store.productRows) {
    const shopeeId = String(product.SHOPEE_PRODUCT_ID || "").trim();

    if (!shopeeId) {
      continue;
    }

    const bucket = productsByShopeeId.get(shopeeId) || [];
    bucket.push(product);
    productsByShopeeId.set(shopeeId, bucket);
  }

  const notFound = [];
  const skuVariation = new Map();

  for (const product of store.productRows) {
    const sku = cellText(product.SKU);

    if (sku && !skuVariation.has(sku)) {
      skuVariation.set(sku, cellText(product.VARIASI));
    }
  }

  const urlToSkus = new Map();
  let variationSkus = 0;
  let fallbackSkus = 0;

  for (const media of mediaRows) {
    let products = [];

    if (media.productId) {
      products = productsByShopeeId.get(media.productId) || [];
    } else if (media.parentSku) {
      const product = findProduct({ store, sku: media.parentSku });
      products = product ? [product] : [];
    }

    if (!products.length) {
      notFound.push(media.productId || media.parentSku);
      continue;
    }

    const twinSkus = new Set();

    for (const product of products) {
      for (const sku of findTwinSkus({
        store,
        product,
        sku: String(product.SKU || "").trim()
      })) {
        twinSkus.add(sku);
      }
    }

    const fallbackUrl = media.galleryUrls[0] || "";

    for (const sku of twinSkus) {
      const url = findVariationUrl(skuVariation.get(sku) || "", media.variations) ||
        fallbackUrl;

      if (!url) {
        continue;
      }

      const bucket = urlToSkus.get(url) || new Set();
      bucket.add(sku);
      urlToSkus.set(url, bucket);

      if (media.variations.some(item => item.url === url)) {
        variationSkus++;
      } else {
        fallbackSkus++;
      }
    }
  }

  const urls = [...urlToSkus.keys()];

  const downloaded = await mapWithConcurrency(
    urls,
    DOWNLOAD_CONCURRENCY,
    async url => {
      try {
        const image = await fetchOriginalImage(url);
        const stored = await storeOriginalPhoto({
          google,
          folderId: google.folderId,
          key: photoKeyForSourceUrl(url),
          fileName: photoFileName({
            sku: photoKeyForSourceUrl(url),
            extension: image.mimeType.split("/")[1]
          }),
          mimeType: image.mimeType,
          buffer: image.buffer
        });

        return {
          url,
          photoUrl: stored.url
        };
      } catch (error) {
        return {
          url,
          error
        };
      }
    }
  );

  const photoBySku = new Map();
  const failed = [];

  for (const item of downloaded) {
    if (item.error) {
      failed.push({
        key: item.url,
        reason: item.error.message
      });
      continue;
    }

    for (const sku of urlToSkus.get(item.url) || []) {
      photoBySku.set(sku, item.photoUrl);
    }
  }

  if (!photoBySku.size) {
    const detail = notFound.length
      ? `Produk tidak ditemukan: ${notFound.slice(0, 5).join(", ")}`
      : failed.slice(0, 3).map(item => `${item.key.slice(0, 70)}: ${item.reason}`).join("; ");

    throw new BusinessError(
      `Tidak ada foto yang berhasil diproses. ${detail}`
    );
  }

  const photoRows = await ensurePhotoSheet({ google });
  const rowIndexBySku = new Map();

  for (const row of photoRows) {
    const sku = cellText(row.SKU);

    if (sku && !rowIndexBySku.has(sku)) {
      rowIndexBySku.set(sku, row.__rowNumber);
    }
  }

  const updates = [];
  const appended = [];

  for (const [sku, photoUrl] of photoBySku) {
    const existingRow = rowIndexBySku.get(sku);

    if (existingRow) {
      updates.push({
        range: `${PHOTO_SHEET}!B${existingRow}`,
        values: [[photoUrl]]
      });
    } else {
      appended.push([sku, photoUrl]);
    }
  }

  for (let index = 0; index < updates.length; index += UPDATE_CHUNK) {
    await batchUpdate({
      google,
      updates: updates.slice(index, index + UPDATE_CHUNK)
    });
  }

  await appendRows({
    google,
    sheetName: PHOTO_SHEET,
    rows: appended
  });

  await syncProductFotoColumn({ google, skus: [...photoBySku.keys()] }).catch(error => {
    console.error("SYNC FOTO GAGAL (import media):", error);
  });

  const imported = downloaded.filter(item => !item.error).length;
  const skuUpdated = photoBySku.size;

  const summary = [
    `${imported}/${urls.length} foto diimpor`,
    `${skuUpdated} SKU diperbarui`,
    variationSkus ? `${variationSkus} SKU foto variasi` : "",
    fallbackSkus ? `${fallbackSkus} SKU cadangan galeri` : "",
    notFound.length ? `${notFound.length} produk tidak ditemukan` : "",
    failed.length ? `${failed.length} foto gagal` : ""
  ].filter(Boolean).join(", ");

  return {
    marketplace: "shopee",
    summary,
    total: mediaRows.length,
    imported,
    skuUpdated,
    variationSkus,
    fallbackSkus,
    notFound,
    failed,
    user: user || ""
  };
}

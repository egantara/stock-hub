import ExcelJS from "exceljs";
import sharp from "sharp";

import { loadStore as defaultLoadStore } from "../google/store.js";
import {
  getPhotoForSku,
  loadPhotoMap,
  normalizePhotoSku
} from "../product/photo.js";
import { loadTemplatePhoto as defaultLoadTemplatePhoto } from "./template.js";

const PHOTO_MAX = 56;
const CROP_MARGIN = 4;
const BACKGROUND_DISTANCE = 48;

function cellText(value) {
  return String(value ?? "").trim();
}

function asNonNegativeInteger(value) {
  const text = cellText(value);

  if (!/^\d+$/.test(text)) {
    return null;
  }

  const number = Number(text);
  return Number.isSafeInteger(number) ? number : null;
}

function productMapFor(store) {
  return new Map((store.productRows || []).map(product => [
    normalizePhotoSku(product.SKU),
    product
  ]).filter(([sku]) => sku));
}

export function validateFactoryOrderItems({ items, store, photoMap = new Map() }) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("Pilih minimal satu SKU untuk pesanan pabrik.");
  }

  const products = productMapFor(store);
  const seen = new Set();

  return items.map(item => {
    const sku = cellText(item?.sku);
    const normalizedSku = normalizePhotoSku(sku);
    const product = products.get(normalizedSku);

    if (!product) {
      const error = new Error(`SKU tidak ditemukan: ${sku || "(kosong)"}`);
      error.statusCode = 400;
      throw error;
    }

    if (seen.has(normalizedSku)) {
      const error = new Error(`SKU duplikat: ${sku}`);
      error.statusCode = 400;
      throw error;
    }
    seen.add(normalizedSku);

    const qtyPesan = asNonNegativeInteger(item?.qty);
    if (qtyPesan === null) {
      const error = new Error(`Qty Pesan harus bilangan bulat tidak negatif: ${sku}`);
      error.statusCode = 400;
      throw error;
    }

    const stock = [...(store.stockMap || new Map())].find(([stockSku]) => normalizePhotoSku(stockSku) === normalizedSku)?.[1];

    return {
      sku: cellText(product.SKU),
      nama: cellText(product.NAMA || product.NAME),
      variasi: cellText(product.VARIASI),
      stok: Number.isFinite(Number(stock?.STOCK)) ? Number(stock.STOCK) : 0,
      qtyPesan,
      catatan: cellText(item?.note),
      foto: getPhotoForSku(photoMap, product.SKU)
    };
  });
}

function imagePixelSize(buffer) {
  try {
    const metadata = sharp(buffer);
    return metadata.metadata();
  } catch (error) {
    return null;
  }
}

export async function cropFactoryPhoto(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    return buffer;
  }

  try {
    const source = sharp(buffer, { failOn: "none" });
    const metadata = await source.metadata();
    if (!metadata.width || !metadata.height || metadata.width * metadata.height > 4_000_000) {
      return buffer;
    }

    const { data, info } = await source.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = info.width;
    const height = info.height;
    const pixelCount = width * height;
    const visited = new Uint8Array(pixelCount);
    const queue = [];
    const background = data;
    const distance = index => {
      const offset = index * 4;
      const dr = background[offset] - background[0];
      const dg = background[offset + 1] - background[1];
      const db = background[offset + 2] - background[2];
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };
    for (let x = 0; x < width; x += 1) {
      if (distance(x) > BACKGROUND_DISTANCE || distance((height - 1) * width + x) > BACKGROUND_DISTANCE) return buffer;
    }
    for (let y = 0; y < height; y += 1) {
      if (distance(y * width) > BACKGROUND_DISTANCE || distance(y * width + width - 1) > BACKGROUND_DISTANCE) return buffer;
    }

    const add = index => {
      if (index < 0 || index >= pixelCount || visited[index]) return;
      if (distance(index) > BACKGROUND_DISTANCE) return;
      visited[index] = 1;
      queue.push(index);
    };
    for (let x = 0; x < width; x += 1) {
      add(x);
      add((height - 1) * width + x);
    }
    for (let y = 0; y < height; y += 1) {
      add(y * width);
      add(y * width + width - 1);
    }

    let head = 0;
    while (head < queue.length) {
      const index = queue[head++];
      if (distance(index) > BACKGROUND_DISTANCE) continue;
      const x = index % width;
      const y = Math.floor(index / width);
      add(index - 1);
      add(index + 1);
      add(index - width);
      add(index + width);
      if (x === 0) visited[index - 1] = 1;
      if (x === width - 1) visited[index + 1] = 1;
      if (y === 0) visited[index - width] = 1;
      if (y === height - 1) visited[index + width] = 1;
    }

    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let index = 0; index < pixelCount; index += 1) {
      if (visited[index]) continue;
      const x = index % width;
      const y = Math.floor(index / width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }

    if (right < left || bottom < top) return buffer;
    const objectWidth = right - left + 1;
    const objectHeight = bottom - top + 1;
    if (objectWidth < 2 || objectHeight < 2 || objectWidth * objectHeight > pixelCount * 0.96) return buffer;

    if (left === 0 || top === 0 || right === width - 1 || bottom === height - 1) {
      return buffer;
    }

    const cropLeft = Math.max(0, left - CROP_MARGIN);
    const cropTop = Math.max(0, top - CROP_MARGIN);
    const cropWidth = Math.min(width - cropLeft, objectWidth + CROP_MARGIN * 2);
    const cropHeight = Math.min(height - cropTop, objectHeight + CROP_MARGIN * 2);
    return await sharp(buffer, { failOn: "none" })
      .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
      .toBuffer();
  } catch (error) {
    return buffer;
  }
}

function scaledSize(buffer) {
  return sharp(buffer, { failOn: "none" })
    .metadata()
    .then(metadata => {
      const width = Number(metadata.width) || PHOTO_MAX;
      const height = Number(metadata.height) || PHOTO_MAX;
      const scale = Math.min(PHOTO_MAX / width, PHOTO_MAX / height, 1);
      return {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale))
      };
    })
    .catch(() => ({ width: PHOTO_MAX, height: PHOTO_MAX }));
}

export async function buildFactoryOrderTemplate({ google, items, validatedItems, deps = {} }) {
  const loadStore = deps.loadStore || defaultLoadStore;
  const loadPhotoMapForBuild = deps.loadPhotoMap || loadPhotoMap;
  const loadTemplatePhoto = deps.loadTemplatePhoto || defaultLoadTemplatePhoto;
  const store = await loadStore({ google });
  const photoMap = await loadPhotoMapForBuild({ google }).catch(() => new Map());
  const selected = validatedItems || validateFactoryOrderItems({ items, store, photoMap });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("PESANAN PABRIK");

  sheet.columns = [
    { header: "FOTO", key: "foto", width: 12 },
    { header: "SKU", key: "sku", width: 30 },
    { header: "NAMA", key: "nama", width: 44 },
    { header: "VARIASI", key: "variasi", width: 26 },
    { header: "STOK SEKARANG", key: "stok", width: 16 },
    { header: "QTY PESAN", key: "qtyPesan", width: 14 },
    { header: "CATATAN", key: "catatan", width: 32 }
  ];
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const imageIds = new Map();

  for (const item of selected) {
    const row = sheet.addRow({
      sku: item.sku,
      nama: item.nama,
      variasi: item.variasi,
      stok: item.stok,
      qtyPesan: item.qtyPesan,
      catatan: item.catatan
    });
    row.height = 56;

    if (!item.foto) {
      continue;
    }

    try {
      const photo = await loadTemplatePhoto(item.foto);
      if (!photo) {
        continue;
      }

      const cropped = await cropFactoryPhoto(photo.buffer);
      const imageKey = cropped.toString("base64");
      let imageId = imageIds.get(imageKey);

      if (!imageId) {
        imageId = workbook.addImage({ buffer: cropped, extension: photo.extension });
        imageIds.set(imageKey, imageId);
      }

      const size = await scaledSize(cropped);
      sheet.addImage(imageId, {
        tl: { col: 0, row: row.number - 1 },
        ext: { width: size.width, height: size.height }
      });
    } catch (error) {
      console.error("FACTORY ORDER PHOTO ERROR:", item.sku, error.message);
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

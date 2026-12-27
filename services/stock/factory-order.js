import ExcelJS from "exceljs";
import sharp from "sharp";

import { loadStore as defaultLoadStore } from "../google/store.js";
import {
  getPhotoForSku,
  loadPhotoMap,
  normalizePhotoSku
} from "../product/photo.js";
import { loadTemplatePhoto as defaultLoadTemplatePhoto } from "./template.js";

const PHOTO_MAX = 112;
const PHOTO_COLUMN_PX = 116;

function cellText(value) {
  return String(value ?? "").trim();
}

function asNonNegativeInteger(value) {
  const text = cellText(value);

  if (text === "") {
    return 0;
  }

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
    { header: "FOTO", key: "foto", width: 16 },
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
    row.height = PHOTO_MAX;

    if (!item.foto) {
      continue;
    }

    try {
      const photo = await loadTemplatePhoto(item.foto);
      if (!photo) {
        continue;
      }

      const imageKey = photo.buffer.toString("base64");
      let imageId = imageIds.get(imageKey);

      if (!imageId) {
        imageId = workbook.addImage({ buffer: photo.buffer, extension: photo.extension });
        imageIds.set(imageKey, imageId);
      }

      const size = await scaledSize(photo.buffer);
      const scaleToColumn = Math.min(PHOTO_COLUMN_PX / size.width, 1);
      sheet.addImage(imageId, {
        tl: { col: 0, row: row.number - 1 },
        ext: {
          width: Math.max(1, Math.round(size.width * scaleToColumn)),
          height: Math.max(1, Math.round(size.height * scaleToColumn))
        }
      });
    } catch (error) {
      console.error("FACTORY ORDER PHOTO ERROR:", item.sku, error.message);
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

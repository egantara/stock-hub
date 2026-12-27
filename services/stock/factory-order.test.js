import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import sharp from "sharp";
import {
  buildFactoryOrderTemplate,
  cropFactoryPhoto,
  validateFactoryOrderItems
} from "./factory-order.js";

test("validateFactoryOrderItems rejects unknown SKU with a client error", () => {
  assert.throws(() => validateFactoryOrderItems({
    items: [{ sku: "missing-sku", qty: "2", note: "" }],
    store: { productRows: [{ SKU: "real-sku", NAMA: "Mug", VARIASI: "Hijau" }], stockMap: new Map() }
  }), error => error.message.includes("SKU tidak ditemukan") && error.statusCode === 400);
});

test("validateFactoryOrderItems rejects invalid quantity", () => {
  assert.throws(() => validateFactoryOrderItems({
    items: [{ sku: "real-sku", qty: "-1", note: "" }],
    store: { productRows: [{ SKU: "real-sku", NAMA: "Mug", VARIASI: "Hijau" }], stockMap: new Map() }
  }), /Qty Pesan/);
});

test("validateFactoryOrderItems normalizes valid items", () => {
  const result = validateFactoryOrderItems({
    items: [{ sku: " real-sku ", qty: "3", note: " prioritas " }],
    store: {
      productRows: [{ SKU: "real-sku", NAMA: "Mug", VARIASI: "Hijau" }],
      stockMap: new Map([["real-sku", { STOCK: "7" }]])
    }
  });

  assert.deepEqual(result, [{
    sku: "real-sku",
    nama: "Mug",
    variasi: "Hijau",
    stok: 7,
    qtyPesan: 3,
    catatan: "prioritas",
    foto: ""
  }]);
});

test("cropFactoryPhoto trims a non-white background around the object", async () => {
  const source = await sharp({
    create: {
      width: 20,
      height: 20,
      channels: 3,
      background: { r: 210, g: 210, b: 210 }
    }
  }).composite([{
    input: {
      create: {
        width: 6,
        height: 6,
        channels: 3,
        background: { r: 40, g: 40, b: 40 }
      }
    },
    left: 7,
    top: 7
  }]).png().toBuffer();

  const cropped = await cropFactoryPhoto(source);
  const metadata = await sharp(cropped).metadata();
  assert.ok(metadata.width < 20);
  assert.ok(metadata.height < 20);
});

test("cropFactoryPhoto falls back when an object touches the image edge", async () => {
  const source = await sharp({
    create: {
      width: 20,
      height: 20,
      channels: 3,
      background: { r: 210, g: 210, b: 210 }
    }
  }).composite([{
    input: {
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: 40, g: 40, b: 40 }
      }
    },
    left: 0,
    top: 6
  }]).png().toBuffer();

  const cropped = await cropFactoryPhoto(source);
  const metadata = await sharp(cropped).metadata();
  assert.equal(metadata.width, 20);
  assert.equal(metadata.height, 20);
});

test("buildFactoryOrderTemplate keeps a row when photo loading throws", async () => {
  const workbookBuffer = await buildFactoryOrderTemplate({
    google: {},
    items: [{ sku: "sku-failed", qty: 2, note: "" }],
    deps: {
      loadStore: async () => ({
        productRows: [{ SKU: "sku-failed", NAMA: "Produk Gagal", VARIASI: "A" }],
        stockMap: new Map([["sku-failed", { STOCK: "5" }]])
      }),
      loadPhotoMap: async () => new Map([["sku-failed", "https://example.test/photo.jpg"]]),
      loadTemplatePhoto: async () => { throw new Error("download failed"); }
    }
  });

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(workbookBuffer);
  assert.equal(workbook.getWorksheet("PESANAN PABRIK").getRow(2).getCell(2).value, "sku-failed");
});

test("validateFactoryOrderItems reads stock with normalized SKU keys", () => {
  const result = validateFactoryOrderItems({
    items: [{ sku: "real-sku", qty: "1", note: "" }],
    store: {
      productRows: [{ SKU: " Real-SKU ", NAMA: "Mug", VARIASI: "Hijau" }],
      stockMap: new Map([["real-sku", { STOCK: "9" }]])
    }
  });

  assert.equal(result[0].stok, 9);
});

test("buildFactoryOrderTemplate creates rows with cropped photo and keeps rows without photo", async () => {
  const workbookBuffer = await buildFactoryOrderTemplate({
    google: {},
    items: [{ sku: "sku-photo", qty: 2, note: "cek" }, { sku: "sku-empty", qty: 1, note: "" }],
    deps: {
      loadStore: async () => ({
        productRows: [
          { SKU: "sku-photo", NAMA: "Produk Foto", VARIASI: "A" },
          { SKU: "sku-empty", NAMA: "Produk Kosong", VARIASI: "B" }
        ],
        stockMap: new Map([
          ["sku-photo", { STOCK: "5" }],
          ["sku-empty", { STOCK: "1" }]
        ])
      }),
      loadPhotoMap: async () => new Map([["sku-photo", "https://drive.google.com/thumbnail?id=abc&sz=w400"]]),
      loadTemplatePhoto: async () => ({
        extension: "png",
        buffer: Buffer.from([
          137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,
          0,0,0,4,0,0,0,4,8,6,0,0,0,169,241,158,126,
          0,0,0,43,73,68,65,84,8,215,99,252,255,255,63,3,6,
          16,192,4,130,137,132,36,196,16,21,196,0,3,17,184,40,
          1,38,18,146,16,67,84,16,3,12,0,197,25,4,1,45,78,
          210,154,0,0,0,0,73,69,78,68,174,66,96,130
        ])
      })
    }
  });

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(workbookBuffer);
  const sheet = workbook.getWorksheet("PESANAN PABRIK");

  assert.deepEqual(sheet.getRow(1).values.slice(1), [
    "FOTO",
    "SKU",
    "NAMA",
    "VARIASI",
    "STOK SEKARANG",
    "QTY PESAN",
    "CATATAN"
  ]);
  assert.deepEqual(sheet.getRow(2).values.slice(2, 8), ["sku-photo", "Produk Foto", "A", 5, 2, "cek"]);
  assert.deepEqual(sheet.getRow(3).values.slice(2, 8), ["sku-empty", "Produk Kosong", "B", 1, 1, ""]);
  assert.equal(workbook.model.media.length > 0, true);
});

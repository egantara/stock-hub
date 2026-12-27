import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import sharp from "sharp";
import {
  buildFactoryOrderTemplate,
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

test("validateFactoryOrderItems treats an empty quantity as zero", () => {
  const result = validateFactoryOrderItems({
    items: [{ sku: "real-sku", qty: "", note: "" }],
    store: {
      productRows: [{ SKU: "real-sku", NAMA: "Mug", VARIASI: "Hijau" }],
      stockMap: new Map()
    }
  });

  assert.equal(result[0].qtyPesan, 0);
});

test("validateFactoryOrderItems treats whitespace-only quantity as zero", () => {
  const result = validateFactoryOrderItems({
    items: [{ sku: "real-sku", qty: "   ", note: "" }],
    store: {
      productRows: [{ SKU: "real-sku", NAMA: "Mug", VARIASI: "Hijau" }],
      stockMap: new Map()
    }
  });

  assert.equal(result[0].qtyPesan, 0);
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

test("buildFactoryOrderTemplate embeds the original photo without cropping", async () => {
  const originalPhoto = await sharp({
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
        buffer: originalPhoto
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
  assert.deepEqual(workbook.model.media[0].buffer, originalPhoto);
  assert.equal(sheet.getColumn(1).width, 16);
  assert.equal(sheet.getRow(2).height, 112);
  assert.equal(sheet._media.length, 1);
  assert.ok(sheet._media[0].range.ext.width <= 116);
  assert.ok(sheet._media[0].range.ext.height <= 112);
});

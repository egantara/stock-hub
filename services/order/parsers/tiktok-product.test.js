import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import XLSX from "xlsx";
import { parseTiktokProduct } from "./tiktok-product.js";

async function withWorkbook(rows, run) {
  const filePath = path.join(
    os.tmpdir(),
    `stock-hub-tiktok-product-${Date.now()}-${Math.random().toString(36).slice(2)}.xlsx`
  );
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(rows),
    "Template"
  );
  XLSX.writeFile(workbook, filePath);

  try {
    return await run(filePath);
  } finally {
    await fs.unlink(filePath).catch(() => {});
  }
}

test("parses the current TikTok batch-edit product template by header", async () => {
  const rows = [
    [
      "product_id",
      "category",
      "product_name",
      "product_status",
      "sku_action",
      "sku_id",
      "variation_name",
      "variation_value",
      "price",
      "quantity",
      "seller_sku"
    ],
    ["V4", "All_Information", "metric"],
    [
      "Product ID",
      "Category",
      "Product name",
      "Product status",
      "SKU information actions",
      "SKU ID",
      "Variation name (theme)",
      "Variation Option",
      "Retail Price (Local Currency)",
      "Quantity",
      "Seller SKU"
    ],
    ["Mandatory", "Mandatory", "Mandatory"],
    ["Uneditable", "", ""],
    [
      "1731305280190580733",
      "Glasses (600036)",
      "Mug Keramik 200ml",
      "Live(1)",
      "Update(1)",
      "1731305280190711805",
      "Color",
      "Cokelat",
      "37500",
      "5",
      "mug-hara-200ml-cokelat"
    ]
  ];

  const products = await withWorkbook(rows, parseTiktokProduct);

  assert.deepEqual(products, [{
    sku: "mug-hara-200ml-cokelat",
    nama: "Mug Keramik 200ml",
    variasi: "Cokelat",
    stock: 5,
    tiktokProductId: "1731305280190580733",
    tiktokVariationId: "1731305280190711805",
    hargaTiktok: 37500
  }]);
});

test("keeps parsing the legacy positional TikTok product layout", async () => {
  const rows = [
    ["product_id", "category", "product_name", "product_status", "sku_action", "sku_id", "variation_name", "variation_value"],
    ["V3", "All_Information", "metric"],
    ["Product ID", "Category", "Product name"],
    ["Mandatory"],
    ["Uneditable"],
    ["173", "", "Mug", "variation-id", "Cokelat", "37500", "5", "mug-cokelat"]
  ];

  const products = await withWorkbook(rows, parseTiktokProduct);

  assert.equal(products[0].sku, "mug-cokelat");
  assert.equal(products[0].tiktokVariationId, "variation-id");
  assert.equal(products[0].hargaTiktok, 37500);
  assert.equal(products[0].stock, 5);
});

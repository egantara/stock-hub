import XLSX from "xlsx";

import {
  BusinessError
} from "../../errors/index.js";

export async function parseTiktokProduct(filePath) {
  const workbook = XLSX.readFile(filePath);

  console.log("SHEETS:", workbook.SheetNames);

  const sheet = workbook.Sheets["Template"];

  if (!sheet) {
    throw new BusinessError(
      `Sheet "Template" tidak ditemukan.

Pastikan menggunakan template TikTok yang benar.`
    );
  }

  console.log("RANGE:", sheet["!ref"]);

  const cellAddresses = Object.keys(sheet)
    .filter(key => /^[A-Z]+\d+$/.test(key))
    .map(key => XLSX.utils.decode_cell(key));
  const lastRow = cellAddresses.length
    ? Math.max(...cellAddresses.map(cell => cell.r)) + 1
    : 0;
  const lastColumn = cellAddresses.length
    ? Math.max(...cellAddresses.map(cell => cell.c))
    : 0;
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: false,
    range: `A1:${XLSX.utils.encode_col(lastColumn)}${lastRow}`
  });

  const header = (rows[0] || []).map(value => String(value || "").trim());
  const isBatchEditTemplate =
    header.includes("product_id") &&
    header.includes("seller_sku");
  const column = name =>
    header.findIndex(value => value.toLowerCase() === name.toLowerCase());
  const index = isBatchEditTemplate
    ? {
        productId: column("product_id"),
        nama: column("product_name"),
        tiktokVariationId: column("sku_id"),
        variasi: column("variation_value"),
        hargaTiktok: column("price"),
        stock: column("quantity"),
        sku: column("seller_sku")
      }
    : {
        productId: 0,
        nama: 2,
        tiktokVariationId: 3,
        variasi: 4,
        hargaTiktok: 5,
        stock: 6,
        sku: 7
      };

  console.log("LAST ROW:", lastRow);

  const products = [];

  // Data TikTok mulai row 6 (index 5) pada format lama maupun batch-edit template.
  for (let row = 5; row < rows.length; row++) {
    const line = rows[row] || [];
    const valueAt = key => line[index[key]];
    const productId = String(valueAt("productId") || "").trim();
    const nama = String(valueAt("nama") || "").trim();
    const tiktokVariationId = String(valueAt("tiktokVariationId") || "").trim();
    const variasi = String(valueAt("variasi") || "").trim();
    const hargaTiktok = Number(valueAt("hargaTiktok") || 0);
    const stock = Number(valueAt("stock") || 0);
    const sku = String(valueAt("sku") || "").trim();

    if (!productId || !sku) {
      continue;
    }

    if (products.length < 3) {
      console.log({
        row: row + 1,
        productId,
        sku,
        nama,
        stock
      });
    }

    products.push({
      sku,
      nama,
      variasi,
      stock,
      tiktokProductId: productId,
      tiktokVariationId,
      hargaTiktok
    });
  }

  console.log("VALID PRODUCTS:", products.length);

  if (products.length) {
    console.log("FIRST PRODUCT:", products[0]);
  }

  return products;
}

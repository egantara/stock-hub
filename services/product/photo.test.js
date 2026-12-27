import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPhotoWritePlan,
  getPhotoForSku,
  planFotoUpdates,
  resolvePhotoUrl
} from "./photo.js";

test("matches PHOTOS SKU values despite case and surrounding whitespace", () => {
  const result = planFotoUpdates({
    header: ["SKU", "FOTO"],
    dataRows: [["  Mug-Hara-200ML  ", "Tidak ada"]],
    photoSkus: new Set(["mug-hara-200ml"])
  });

  assert.equal(result.checked, 1);
  assert.equal(result.marked, 1);
  assert.deepEqual(result.updates, [{
    range: "PRODUCTS!B2",
    values: [["Ada"]]
  }]);
});

test("returns a photo URL even when the SKU case differs", () => {
  const photoMap = new Map([["mug-hara-200ml-hijau", "https://drive.google.com/thumbnail?id=abc&sz=w400"]]);

  assert.equal(
    getPhotoForSku(photoMap, "MUG-HARA-200ML-HIJAU"),
    "https://drive.google.com/thumbnail?id=abc&sz=w400"
  );
});

test("updates an existing photo row despite SKU case and whitespace differences", () => {
  const result = buildPhotoWritePlan({
    rows: [{ SKU: "  MUG-01 ", __rowNumber: 7 }],
    skus: ["mug-01"],
    url: "https://drive.google.com/thumbnail?id=photo"
  });

  assert.deepEqual(result, {
    updates: [{ range: "PHOTOS!B7", values: [["https://drive.google.com/thumbnail?id=photo"]] }],
    appended: []
  });
});

test("normalizes Drive view URLs to thumbnail URLs for browser images", () => {
  assert.equal(
    resolvePhotoUrl("https://drive.google.com/uc?export=view&id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456"),
    "https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456&sz=w400"
  );
});

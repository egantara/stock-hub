import test from "node:test";
import assert from "node:assert/strict";
import {
  findVariationUrl,
  parseMediaRows
} from "./photo-file.js";
import { photoKeyForSourceUrl } from "./photo-drive.js";

test("maps Hijau to its variation image instead of the gallery fallback", async () => {
  const variations = [
    { name: "Cokelat", url: "https://example.test/brown" },
    { name: "Natural", url: "https://example.test/natural" },
    { name: "Hijau Gradasi", url: "https://example.test/gradient" },
    { name: "Hijau", url: "https://example.test/green" }
  ];

  assert.equal(
    findVariationUrl("Hijau", variations),
    "https://example.test/green"
  );
});

test("creates a stable key for the same media source URL", () => {
  assert.equal(
    photoKeyForSourceUrl("https://example.test/photo.jpg"),
    photoKeyForSourceUrl("https://example.test/photo.jpg")
  );
  assert.notEqual(
    photoKeyForSourceUrl("https://example.test/photo.jpg"),
    photoKeyForSourceUrl("https://example.test/other.jpg")
  );
});

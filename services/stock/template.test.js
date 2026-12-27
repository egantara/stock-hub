import test from "node:test";
import assert from "node:assert/strict";
import { loadTemplatePhoto } from "./template.js";

test("loads a Drive photo URL as an Excel-compatible JPEG image", async () => {
  const result = await loadTemplatePhoto(
    "https://drive.google.com/uc?export=view&id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456",
    async url => {
      assert.equal(
        url,
        "https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456&sz=w400"
      );
      return {
        data: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
        headers: { "content-type": "image/jpeg" }
      };
    }
  );

  assert.equal(result.extension, "jpeg");
  assert.deepEqual(result.buffer, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
});

test("returns null when a photo URL cannot be downloaded", async () => {
  const result = await loadTemplatePhoto(
    "https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456&sz=w400",
    async () => {
      throw new Error("download failed");
    }
  );

  assert.equal(result, null);
});

import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import {
  assertPhotoWriteReady,
  photoFileName,
  storeOriginalPhoto
} from "./photo-drive.js";
import { buildPhotoWritePlan } from "./photo.js";

function driveStub({ existing = [], permissions = [], permissionError = null } = {}) {
  const calls = [];
  const drive = {
    calls,
    files: {
      list: async options => {
        calls.push(["list", options]);
        return { data: { files: existing } };
      },
      create: async options => {
        calls.push(["create", options]);
        return { data: { id: "new-file-id" } };
      },
      update: async options => {
        calls.push(["update", options]);
        return { data: { id: "existing-file-id" } };
      }
    },
    permissions: {
      list: async options => {
        calls.push(["permission-list", options]);
        return { data: { permissions } };
      },
      update: async options => {
        calls.push(["permission-update", options]);
        return { data: { id: "permission-id" } };
      },
      create: async options => {
        calls.push(["permission", options]);
        if (permissionError) {
          throw permissionError;
        }
        return { data: { id: "permission-id" } };
      }
    }
  };

  return drive;
}

test("builds a safe SKU-based original photo filename", () => {
  assert.equal(
    photoFileName({ sku: "mug/hara 200ml", extension: "jpeg" }),
    "mug-hara-200ml.jpeg"
  );
});

test("rejects a missing Drive folder before calling Drive", async () => {
  const drive = driveStub();

  await assert.rejects(
    storeOriginalPhoto({
      google: { photoDrive: drive },
      folderId: "",
      key: "sku:mug-hara",
      fileName: "mug-hara.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("original")
    }),
    /Google Drive photo folder is not configured/
  );

  assert.equal(drive.calls.length, 0);
});

test("validates photo write configuration before any storage work", () => {
  assert.throws(
    () => assertPhotoWriteReady({ folderId: "folder-id", google: {} }),
    /Google Drive OAuth configuration is incomplete/
  );
});

test("accepts OAuth configuration loaded from the License Sheet", () => {
  assert.doesNotThrow(() => assertPhotoWriteReady({
    folderId: "folder-id",
    google: {
      photoDriveConfig: {
        clientId: "sheet-client-id",
        clientSecret: "sheet-client-secret",
        refreshToken: "sheet-refresh-token"
      }
    }
  }));
});

test("rejects photo writes without an OAuth Drive client or OAuth configuration", async () => {
  const drive = driveStub();

  await assert.rejects(
    storeOriginalPhoto({
      google: { drive },
      folderId: "folder-id",
      key: "sku:mug-hara",
      fileName: "mug-hara.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("original")
    }),
    /Google Drive OAuth configuration is incomplete/
  );

  assert.equal(drive.calls.length, 0);
});

test("keeps an inherited public permission without trying to lower its role", async () => {
  const drive = driveStub({
    permissions: [{ id: "inherited-anyone", type: "anyone", role: "writer" }]
  });

  const result = await storeOriginalPhoto({
    google: { photoDrive: drive },
    folderId: "folder-id",
    key: "sku:mug-hara",
    fileName: "mug-hara.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("original")
  });

  assert.equal(result.fileId, "new-file-id");
  assert.equal(
    drive.calls.some(([type]) => type === "permission-update" || type === "permission"),
    false
  );
});

test("creates an original file, grants public read access, and returns its URL", async () => {
  const drive = driveStub();
  const serviceDrive = driveStub();
  const buffer = Buffer.from("original-photo-bytes");

  const result = await storeOriginalPhoto({
    google: { drive: serviceDrive, photoDrive: drive },
    folderId: "folder-id",
    key: "sku:mug-hara",
    fileName: "mug-hara.jpg",
    mimeType: "image/jpeg",
    buffer
  });

  assert.deepEqual(result, {
    fileId: "new-file-id",
    url: "https://drive.google.com/uc?export=view&id=new-file-id"
  });

  const create = drive.calls.find(([type]) => type === "create");
  assert.equal(create[1].requestBody.name, "mug-hara.jpg");
  assert.deepEqual(create[1].requestBody.parents, ["folder-id"]);
  assert.deepEqual(create[1].requestBody.appProperties, { photoKey: "sku:mug-hara" });
  assert.equal(create[1].media.mimeType, "image/jpeg");
  assert.match(
    drive.calls.find(([type]) => type === "list")[1].q,
    /appProperties has \{ key='photoKey' and value='sku:mug-hara' \}/
  );
  assert.ok(create[1].media.body instanceof Readable);
  assert.deepEqual(await streamToBuffer(create[1].media.body), buffer);

  const permission = drive.calls.find(([type]) => type === "permission");
  assert.deepEqual(permission[1].requestBody, { type: "anyone", role: "reader" });
  assert.equal(serviceDrive.calls.length, 0);
});

test("updates an existing keyed file instead of creating a duplicate", async () => {
  const drive = driveStub({
    existing: [{ id: "existing-file-id", appProperties: { photoKey: "sku:mug-hara" } }]
  });

  const result = await storeOriginalPhoto({
    google: { photoDrive: drive },
    folderId: "folder-id",
    key: "sku:mug-hara",
    fileName: "mug-hara.webp",
    mimeType: "image/webp",
    buffer: Buffer.from("new-original")
  });

  assert.equal(result.fileId, "existing-file-id");
  assert.equal(drive.calls.filter(([type]) => type === "create").length, 0);
  assert.equal(drive.calls.filter(([type]) => type === "update").length, 1);
  assert.equal(drive.calls.filter(([type]) => type === "permission").length, 1);
});

test("builds a Drive URL write plan for all twin SKUs", () => {
  const plan = buildPhotoWritePlan({
    rows: [
      { SKU: "mug-hara-200ml-hijau", __rowNumber: 4 },
      { SKU: "mug-hara-200ml-hijau-tiktok", __rowNumber: 5 }
    ],
    skus: ["mug-hara-200ml-hijau", "mug-hara-200ml-hijau-tiktok"],
    url: "https://drive.google.com/uc?export=view&id=drive-id"
  });

  assert.deepEqual(plan.updates, [
    {
      range: "PHOTOS!B4",
      values: [["https://drive.google.com/uc?export=view&id=drive-id"]]
    },
    {
      range: "PHOTOS!B5",
      values: [["https://drive.google.com/uc?export=view&id=drive-id"]]
    }
  ]);
  assert.deepEqual(plan.appended, []);
});

test("propagates Drive failures", async () => {
  const error = new Error("Drive unavailable");
  const drive = driveStub({ permissionError: error });

  await assert.rejects(
    storeOriginalPhoto({
      google: { photoDrive: drive },
      folderId: "folder-id",
      key: "sku:mug-hara",
      fileName: "mug-hara.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from("original")
    }),
    error
  );
});

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

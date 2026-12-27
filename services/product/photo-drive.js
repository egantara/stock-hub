import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import {
  createOAuthDrive,
  requireOAuthDriveConfig
} from "../google/drive-oauth.js";

const DRIVE_VIEW_URL = "https://drive.google.com/uc?export=view&id=";

export function escapeDriveQueryValue(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'");
}

export function photoKeyForSourceUrl(url) {
  return `media:${createHash("sha256").update(String(url || "")).digest("hex")}`;
}

export function photoFileName({ sku, extension = "jpg" }) {
  const safeSku = String(sku || "photo")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "photo";
  const safeExtension = String(extension || "jpg")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "jpg";

  return `${safeSku}.${safeExtension}`;
}

export function assertPhotoWriteReady({ folderId, google }) {
  if (!String(folderId || "").trim()) {
    throw new Error("Google Drive photo folder is not configured.");
  }

  if (!google?.photoDrive) {
    requireOAuthDriveConfig(google?.photoDriveConfig);
  }
}

export async function storeOriginalPhoto({
  google,
  folderId,
  key,
  fileName,
  mimeType,
  buffer
}) {
  const cleanFolderId = String(folderId || "").trim();
  assertPhotoWriteReady({ folderId: cleanFolderId, google });
  const drive = google?.photoDrive || createOAuthDrive({
    ...requireOAuthDriveConfig(google?.photoDriveConfig),
    googleApi: google?.googleApi
  }).drive;

  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error("Original photo data is required.");
  }

  const escapedKey = escapeDriveQueryValue(key);
  const existing = await drive.files.list({
    q: `'${cleanFolderId}' in parents and trashed = false and appProperties has { key='photoKey' and value='${escapedKey}' }`,
    fields: "files(id,appProperties)",
    pageSize: 1,
    spaces: "drive"
  });
  const existingFile = existing.data.files?.[0];
  const media = {
    mimeType,
    body: Readable.from(buffer)
  };
  let fileId;

  if (existingFile?.id) {
    const updated = await drive.files.update({
      fileId: existingFile.id,
      requestBody: {
        name: fileName,
        mimeType,
        appProperties: {
          photoKey: String(key || "")
        }
      },
      media,
      fields: "id"
    });
    fileId = updated.data.id || existingFile.id;
  } else {
    const created = await drive.files.create({
      requestBody: {
        name: fileName,
        parents: [cleanFolderId],
        mimeType,
        appProperties: {
          photoKey: String(key || "")
        }
      },
      media,
      fields: "id"
    });
    fileId = created.data.id;
  }

  const permissions = await drive.permissions.list({
    fileId,
    fields: "permissions(id,type,role)"
  });
  const publicPermission = (permissions.data.permissions || []).find(permission =>
    permission.type === "anyone"
  );

  if (!publicPermission) {
    await drive.permissions.create({
      fileId,
      requestBody: {
        type: "anyone",
        role: "reader"
      },
      fields: "id"
    });
  }

  return {
    fileId,
    url: `${DRIVE_VIEW_URL}${fileId}`
  };
}

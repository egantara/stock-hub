import test from "node:test";
import assert from "node:assert/strict";
import { buildPhotoDriveConfig } from "./google-config.js";

test("prefers per-client OAuth values from the License Sheet", () => {
  const config = buildPhotoDriveConfig({
    GOOGLE_DRIVE_OAUTH_CLIENT_ID: "sheet-client-id",
    GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: "sheet-client-secret",
    GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN: "sheet-refresh-token",
    GOOGLE_DRIVE_FOLDER_ID: "sheet-folder-id"
  }, {
    GOOGLE_DRIVE_OAUTH_CLIENT_ID: "env-client-id",
    GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: "env-client-secret",
    GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN: "env-refresh-token",
    GOOGLE_DRIVE_FOLDER_ID: "env-folder-id"
  });

  assert.deepEqual(config, {
    clientId: "sheet-client-id",
    clientSecret: "sheet-client-secret",
    refreshToken: "sheet-refresh-token",
    folderId: "sheet-folder-id"
  });
});

test("uses environment values when License Sheet OAuth fields are empty", () => {
  const config = buildPhotoDriveConfig({}, {
    GOOGLE_DRIVE_OAUTH_CLIENT_ID: "env-client-id",
    GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: "env-client-secret",
    GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN: "env-refresh-token",
    GOOGLE_DRIVE_FOLDER_ID: "env-folder-id"
  });

  assert.deepEqual(config, {
    clientId: "env-client-id",
    clientSecret: "env-client-secret",
    refreshToken: "env-refresh-token",
    folderId: "env-folder-id"
  });
});

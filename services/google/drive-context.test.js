import test from "node:test";
import assert from "node:assert/strict";
import { createGoogleSheets } from "./auth.js";
import { createOAuthDrive } from "./drive-oauth.js";

test("keeps Sheets service-account client separate from OAuth photo Drive", () => {
  const sheetsApi = { kind: "sheets-service-account" };
  const serviceDriveApi = { kind: "service-account-drive" };
  const photoDriveApi = { kind: "oauth-photo-drive" };
  const googleApi = {
    auth: {
      GoogleAuth: class {
        constructor() {}
      },
      OAuth2: class {
        setCredentials() {}
      }
    },
    sheets: () => sheetsApi,
    drive: ({ auth }) => auth?.constructor?.name === "OAuth2"
      ? photoDriveApi
      : serviceDriveApi
  };

  const sheets = createGoogleSheets({
    sheetId: "sheet-id",
    projectId: "project-id",
    clientEmail: "service@example.com",
    privateKey: "private-key",
    folderId: "folder-id",
    photoDriveConfig: {
      clientId: "sheet-client-id",
      clientSecret: "sheet-client-secret",
      refreshToken: "sheet-refresh-token"
    },
    googleApi
  });
  const oauth = createOAuthDrive({
    clientId: "client-id",
    clientSecret: "client-secret",
    refreshToken: "refresh-token",
    googleApi
  });

  assert.equal(sheets.sheets, sheetsApi);
  assert.equal(sheets.drive, serviceDriveApi);
  assert.deepEqual(sheets.photoDriveConfig, {
    clientId: "sheet-client-id",
    clientSecret: "sheet-client-secret",
    refreshToken: "sheet-refresh-token"
  });
  assert.equal(oauth.drive, photoDriveApi);
});

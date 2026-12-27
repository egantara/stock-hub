import test from "node:test";
import assert from "node:assert/strict";
import {
  createOAuthDrive,
  requireOAuthDriveConfig
} from "./drive-oauth.js";

test("rejects incomplete OAuth Drive configuration", () => {
  assert.throws(
    () => requireOAuthDriveConfig({
      GOOGLE_DRIVE_OAUTH_CLIENT_ID: "client-id",
      GOOGLE_DRIVE_OAUTH_CLIENT_SECRET: "",
      GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN: "refresh-token"
    }),
    /Google Drive OAuth configuration is incomplete/
  );
});

test("creates a Drive client with an offline refresh token", () => {
  const calls = [];
  const googleStub = {
    auth: {
      OAuth2: class {
        constructor(clientId, clientSecret) {
          calls.push(["oauth", clientId, clientSecret]);
        }

        setCredentials(credentials) {
          calls.push(["credentials", credentials]);
        }
      }
    },
    drive: options => {
      calls.push(["drive", options]);
      return { kind: "oauth-drive" };
    }
  };

  const result = createOAuthDrive({
    clientId: "client-id",
    clientSecret: "client-secret",
    refreshToken: "refresh-token",
    googleApi: googleStub
  });

  assert.deepEqual(result.drive, { kind: "oauth-drive" });
  assert.deepEqual(calls, [
    ["oauth", "client-id", "client-secret"],
    ["credentials", { refresh_token: "refresh-token" }],
    ["drive", { version: "v3", auth: calls[0] }]
  ].map((entry, index) => index === 2
    ? [entry[0], { version: "v3", auth: result.auth }]
    : entry));
  assert.equal(result.scope, "https://www.googleapis.com/auth/drive");
});

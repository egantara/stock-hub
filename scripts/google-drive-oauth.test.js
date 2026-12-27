import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAuthorizationUrl,
  formatRefreshTokenOutput
} from "./google-drive-oauth.js";

test("builds an offline Drive authorization URL", () => {
  const url = buildAuthorizationUrl({
    clientId: "client-id",
    redirectUri: "http://localhost:3000/oauth2callback"
  });
  const params = new URL(url).searchParams;

  assert.equal(params.get("client_id"), "client-id");
  assert.equal(params.get("redirect_uri"), "http://localhost:3000/oauth2callback");
  assert.equal(params.get("access_type"), "offline");
  assert.equal(params.get("prompt"), "consent");
  assert.equal(params.get("scope"), "https://www.googleapis.com/auth/drive");
});

test("formats only the refresh token for manual Vercel configuration", () => {
  assert.equal(
    formatRefreshTokenOutput({ refresh_token: "refresh-token", access_token: "access-token" }),
    "GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN=refresh-token"
  );
});

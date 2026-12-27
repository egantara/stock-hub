import { google } from "googleapis";

export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

export function requireOAuthDriveConfig(env = process.env) {
  env = env || {};

  const clientId = String(
    env.GOOGLE_DRIVE_OAUTH_CLIENT_ID ?? env.clientId ?? ""
  ).trim();
  const clientSecret = String(
    env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET ?? env.clientSecret ?? ""
  ).trim();
  const refreshToken = String(
    env.GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN ?? env.refreshToken ?? ""
  ).trim();

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Google Drive OAuth configuration is incomplete.");
  }

  return {
    clientId,
    clientSecret,
    refreshToken
  };
}

export function createOAuthDrive({
  clientId,
  clientSecret,
  refreshToken,
  googleApi = google
}) {
  const auth = new googleApi.auth.OAuth2(clientId, clientSecret);
  auth.setCredentials({ refresh_token: refreshToken });

  return {
    auth,
    drive: googleApi.drive({
      version: "v3",
      auth
    }),
    scope: GOOGLE_DRIVE_SCOPE
  };
}

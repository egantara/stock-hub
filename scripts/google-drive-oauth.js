import { google } from "googleapis";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { stdin as input, stdout as output } from "node:process";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
export const DEFAULT_REDIRECT_URI = "http://localhost:3000/oauth2callback";

export function buildAuthorizationUrl({ clientId, redirectUri = DEFAULT_REDIRECT_URI }) {
  const oauth = new google.auth.OAuth2(clientId, undefined, redirectUri);

  return oauth.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [DRIVE_SCOPE]
  });
}

export function formatRefreshTokenOutput(tokens) {
  const refreshToken = String(tokens?.refresh_token || "").trim();

  if (!refreshToken) {
    throw new Error("Google did not return a refresh token.");
  }

  return `GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN=${refreshToken}`;
}

export async function exchangeAuthorizationCode({
  clientId,
  clientSecret,
  code,
  redirectUri = DEFAULT_REDIRECT_URI,
  googleApi = google
}) {
  const oauth = new googleApi.auth.OAuth2(clientId, clientSecret, redirectUri);
  const { tokens } = await oauth.getToken(code);
  return tokens;
}

async function main() {
  const clientId = String(process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET || "").trim();

  if (!clientId || !clientSecret) {
    throw new Error(
      "Set GOOGLE_DRIVE_OAUTH_CLIENT_ID and GOOGLE_DRIVE_OAUTH_CLIENT_SECRET before running this helper."
    );
  }

  const redirectUri = DEFAULT_REDIRECT_URI;
  const url = buildAuthorizationUrl({ clientId, redirectUri });
  console.log("Open this URL in the Google account that owns the photo folder:");
  console.log(url);
  console.log(`After authorization, paste the code from ${redirectUri}:`);

  const reader = readline.createInterface({ input, output });
  const code = await reader.question("> ");
  reader.close();

  const tokens = await exchangeAuthorizationCode({
    clientId,
    clientSecret,
    code,
    redirectUri
  });

  console.log(formatRefreshTokenOutput(tokens));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

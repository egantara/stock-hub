function clean(value) {
  return String(value ?? "").trim();
}

function firstValue(sheetValue, envValue) {
  return clean(sheetValue) || clean(envValue);
}

export function buildPhotoDriveConfig(license = {}, env = process.env) {
  return {
    clientId: firstValue(
      license.GOOGLE_DRIVE_OAUTH_CLIENT_ID,
      env.GOOGLE_DRIVE_OAUTH_CLIENT_ID
    ),
    clientSecret: firstValue(
      license.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET,
      env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET
    ),
    refreshToken: firstValue(
      license.GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN,
      env.GOOGLE_DRIVE_OAUTH_REFRESH_TOKEN
    ),
    folderId: firstValue(
      license.GOOGLE_DRIVE_FOLDER_ID,
      env.GOOGLE_DRIVE_FOLDER_ID
    )
  };
}

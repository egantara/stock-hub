export function getNativeReportFileName(marketplace, downloadInfo = {}, exportRes = {}) {
  if (marketplace !== 'tokopedia') return null;
  const name = String(downloadInfo?.filename || exportRes?.fileName || '').split(/[\\/]/).pop() || '';
  return name || null;
}

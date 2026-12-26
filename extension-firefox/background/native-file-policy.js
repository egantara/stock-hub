export function getNativeReportFileName(marketplace, downloadInfo = {}, exportRes = {}) {
  if (!['shopee', 'tokopedia'].includes(marketplace)) return null;
  const name = String(downloadInfo?.filename || exportRes?.fileName || '').split(/[\\/]/).pop() || '';
  return /\.(?:csv|xlsx)$/i.test(name) ? name : null;
}

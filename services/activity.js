function displayMarketplace(value) {
  const normalized = String(value || "").trim().toUpperCase();
  return normalized === "TOKOPEDIA" ? "TIKTOK" : normalized;
}

function formatTime(value) {
  return String(value || "").trim();
}

function normalizeActivityStatus(value) {
  const status = String(value || "").trim().toLowerCase();
  return ["failed", "failure", "error", "errored", "gagal"].includes(status)
    ? "failed"
    : "success";
}

export function normalizeActivityRow(row) {
  if (row.TYPE === "UPLOAD" || row.TYPE === "DOWNLOAD") {
    const label = row.TYPE === "UPLOAD"
      ? `UPLOAD ORDER ${displayMarketplace(row.MARKETPLACE)}`
      : `DOWNLOAD ${displayMarketplace(row.MARKETPLACE)}`;
    return {
      command: label,
      sku: "",
      qty: "",
      marketplace: displayMarketplace(row.MARKETPLACE),
      user: row.USER || "",
      time: formatTime(row.TIMESTAMP || ""),
      activityType: row.TYPE,
      status: normalizeActivityStatus(row.STATUS),
      detail: row.ERROR || row.REASON || row.MESSAGE || ""
    };
  }

  return {
    command: row.COMMAND || row.AKSI || row.ACTION || "Activity",
    sku: row.SKU || "",
    qty: row.QTY || "",
    marketplace: row.MARKETPLACE || "",
    user: row.USER || "",
    time: formatTime(row.TIMESTAMP || row.DATE || row.CREATED_AT || row.WAKTU),
    activityType: "STOCK",
    status: normalizeActivityStatus(row.STATUS),
    detail: row.ERROR || row.REASON || row.MESSAGE || ""
  };
}

export function groupActivities(logs, fileLogs = []) {
  const groups = new Map();
  const orderItemsByMarketplace = new Map();

  for (const row of logs) {
    if (row.COMMAND !== "SALES" || !row.SKU) continue;
    const marketplace = displayMarketplace(row.MARKETPLACE);
    const items = orderItemsByMarketplace.get(marketplace) || [];
    items.push({ sku: row.SKU, qty: row.QTY || "" });
    orderItemsByMarketplace.set(marketplace, items);
  }

  const allRows = [
    ...logs.map(row => ({ _source: "LOG", ...row })),
    ...fileLogs.map(row => ({ _source: "FILE_LOG", ...row }))
  ];

  for (const row of allRows) {
    const activity = normalizeActivityRow(row);
    const batchKey = [activity.command, activity.marketplace, activity.user, activity.time].join("\u0000");
    const group = groups.get(batchKey) || { ...activity, count: 0, items: [] };

    if (!groups.has(batchKey)) groups.set(batchKey, group);
    group.count += 1;

    if (activity.activityType === "UPLOAD" && activity.command.startsWith("UPLOAD ORDER")) {
      const marketplace = displayMarketplace(activity.marketplace);
      group.items = orderItemsByMarketplace.get(marketplace) || [];
      group.count = group.items.length;
    }

    if (activity.sku) {
      group.items.push({ sku: activity.sku, qty: activity.qty });
    }
  }

  return Array.from(groups.values()).reverse();
}

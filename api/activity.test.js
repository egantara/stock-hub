import test from "node:test";
import assert from "node:assert/strict";
import { groupActivities, normalizeActivityRow } from "../services/activity.js";

test("normalizeActivityRow preserves failure status and reason details", () => {
  const activity = normalizeActivityRow({
    COMMAND: "RESTOCK",
    SKU: "SKU-01",
    QTY: "4",
    MARKETPLACE: "Shopee",
    USER: "operator",
    TIMESTAMP: "2026-12-27 10:00",
    STATUS: "failed",
    ERROR: "Stock sheet unavailable"
  });

  assert.deepEqual(activity, {
    command: "RESTOCK",
    sku: "SKU-01",
    qty: "4",
    marketplace: "Shopee",
    user: "operator",
    time: "2026-12-27 10:00",
    activityType: "STOCK",
    status: "failed",
    detail: "Stock sheet unavailable"
  });
});

test("normalizeActivityRow maps uppercase failure status to failed", () => {
  assert.equal(normalizeActivityRow({ TYPE: "DOWNLOAD", STATUS: "FAILED" }).status, "failed");
  assert.equal(normalizeActivityRow({ TYPE: "DOWNLOAD", STATUS: "error" }).status, "failed");
});

test("groupActivities keeps every SKU and quantity in an activity group", () => {
  const activities = groupActivities([
    { COMMAND: "RESTOCK", SKU: "SKU-01", QTY: "4", USER: "operator", TIMESTAMP: "same" },
    { COMMAND: "RESTOCK", SKU: "SKU-02", QTY: "7", USER: "operator", TIMESTAMP: "same" }
  ]);

  assert.equal(activities.length, 1);
  assert.deepEqual(activities[0].items, [
    { sku: "SKU-01", qty: "4" },
    { sku: "SKU-02", qty: "7" }
  ]);
});

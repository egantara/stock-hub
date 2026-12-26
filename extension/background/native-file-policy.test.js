import test from 'node:test';
import assert from 'node:assert/strict';
import { getNativeReportFileName } from './native-file-policy.js';

test('routes Shopee XLSX files to the native helper by basename', () => {
  assert.equal(getNativeReportFileName('shopee', { filename: 'C:\\Downloads\\orders.xlsx' }, {}), 'orders.xlsx');
});

test('does not route missing Tokopedia filenames to the native helper', () => {
  assert.equal(getNativeReportFileName('tokopedia', {}, {}), null);
});

test('routes Tokopedia reports to the native helper by basename', () => {
  assert.equal(
    getNativeReportFileName('tokopedia', { filename: 'C:\\Downloads\\All order.csv' }, {}),
    'All order.csv'
  );
});

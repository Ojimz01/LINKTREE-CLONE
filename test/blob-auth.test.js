const test = require('node:test');
const assert = require('node:assert/strict');
const {
  classifyReadWriteToken,
  getBlobAuthConfig,
  safeBlobDiagnostic,
} = require('../src/blob-auth');

const validToken = 'vercel_blob_rw_GczEd64fNWqSlgJT_7e2njT42MuqPQ8FhLv3GUDKdwIYrem';

test('read-write token structural validation accepts official token components', () => {
  const result = classifyReadWriteToken(validToken);
  assert.equal(result.valid, true);
  assert.equal(result.classification, 'structural');
  assert.equal(result.storeId, 'GczEd64fNWqSlgJT');
  assert.equal(result.secretLength, 30);
});

test('structural validation accepts base64url secret characters and surrounding whitespace', () => {
  const leadingTrailing = classifyReadWriteToken(`  vercel_blob_rw_store123_abc_DEF-123  `);
  assert.equal(leadingTrailing.valid, true);
  assert.equal(leadingTrailing.surroundingWhitespaceDetected, true);
  assert.equal(leadingTrailing.normalizationOccurred, true);
  assert.equal(leadingTrailing.internalWhitespaceDetected, false);
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_abc.DEF').valid, true);
});

test('invalid token inputs are classified without exposing credentials', () => {
  assert.equal(classifyReadWriteToken(undefined).classification, 'missing');
  assert.equal(classifyReadWriteToken('').classification, 'empty');
  assert.equal(classifyReadWriteToken('"vercel_blob_rw_store123_secret"').classification, 'quoted');
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_secret extra').classification, 'whitespace');
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_secret extra').internalWhitespaceDetected, true);
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_secret extra').normalizationOccurred, false);
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_secret\u200Bextra').classification, 'hidden-unicode');
  assert.equal(classifyReadWriteToken('other_blob_rw_store123_secret').classification, 'wrong-prefix');
  assert.equal(classifyReadWriteToken('vercel_blob_rw_store123_').classification, 'missing-component');
  assert.equal(classifyReadWriteToken('arbitrary-string').classification, 'wrong-prefix');
});

test('store ID comparison accepts store_ prefix and rejects mismatches', () => {
  const same = getBlobAuthConfig({
    BLOB_READ_WRITE_TOKEN: validToken,
    BLOB_STORE_ID: 'store_GczEd64fNWqSlgJT',
  });
  assert.equal(same.error, undefined);
  assert.equal(same.tokenStoreId, 'GczEd64fNWqSlgJT');

  const mismatch = getBlobAuthConfig({
    BLOB_READ_WRITE_TOKEN: validToken,
    BLOB_STORE_ID: 'store_other',
  });
  assert.match(mismatch.error, /different Blob store/);
  assert.equal(mismatch.classification, 'store-mismatch');
});

test('safe diagnostics never include token values', () => {
  const config = getBlobAuthConfig({ BLOB_READ_WRITE_TOKEN: validToken });
  const diagnostic = safeBlobDiagnostic(config, 'upload', {
    code: 'ACCESS_DENIED',
    message: `Bearer ${validToken} failed`,
  });
  assert.equal(JSON.stringify(diagnostic).includes(validToken), false);
  assert.match(diagnostic.errorMessage, /\[redacted\]/);
  assert.equal(diagnostic.classification, 'structural');
  assert.equal(diagnostic.finalConfigurationPassedValidation, true);
});

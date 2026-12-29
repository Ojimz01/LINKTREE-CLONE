function normalizeBlobStoreId(storeId) {
  return String(storeId || '').trim().replace(/^store_/i, '');
}

function classifyReadWriteToken(rawToken) {
  if (rawToken === undefined || rawToken === null) {
    return { classification: 'missing', valid: false };
  }
  const raw = String(rawToken);
  if (!raw.trim()) {
    return { classification: 'empty', valid: false };
  }
  const token = raw.trim();
  if (/^[\"']|[\"']$/.test(token)) {
    return { classification: 'quoted', valid: false };
  }
  if (/[\r\n\t]/.test(token) || /\s/.test(token)) {
    return { classification: 'whitespace', valid: false };
  }
  if (!token.startsWith('vercel_blob_rw_')) {
    return { classification: 'wrong-prefix', valid: false };
  }
  const parts = token.split('_');
  if (parts.length < 5 || parts[0] !== 'vercel' || parts[1] !== 'blob' || parts[2] !== 'rw') {
    return { classification: 'invalid-components', valid: false };
  }
  const storeId = parts[3];
  const secret = parts.slice(4).join('_');
  if (!storeId || !secret) {
    return { classification: 'missing-component', valid: false };
  }
  return {
    classification: 'structural',
    valid: true,
    token,
    storeId,
    secretLength: secret.length,
  };
}

function getBlobAuthConfig(env = process.env) {
  const rawToken = env.BLOB_READ_WRITE_TOKEN;
  const classified = classifyReadWriteToken(rawToken);
  if (!classified.valid) {
    return {
      error: classified.classification === 'missing'
        ? 'BLOB_READ_WRITE_TOKEN is missing.'
        : `BLOB_READ_WRITE_TOKEN has an invalid format (${classified.classification}).`,
      classification: classified.classification,
      envExists: rawToken !== undefined && rawToken !== null,
      envEmpty: rawToken === undefined || rawToken === null || !String(rawToken).trim(),
    };
  }

  const configuredStoreId = normalizeBlobStoreId(env.BLOB_STORE_ID);
  if (configuredStoreId && normalizeBlobStoreId(classified.storeId) !== configuredStoreId) {
    return {
      error: 'BLOB_READ_WRITE_TOKEN belongs to a different Blob store than BLOB_STORE_ID.',
      classification: 'store-mismatch',
      envExists: true,
      envEmpty: false,
      tokenStoreId: classified.storeId,
      configuredStoreId,
    };
  }

  return {
    token: classified.token,
    tokenStoreId: classified.storeId,
    classification: 'structural',
    envExists: true,
    envEmpty: false,
  };
}

function safeBlobDiagnostic(config, stage, error) {
  const err = error && typeof error === 'object' ? error : {};
  const message = String(err.message || error || '').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/vercel_blob_rw_[^\s]+/gi, 'vercel_blob_rw_[redacted]')
    .replace(/token=[^\s&]+/gi, 'token=[redacted]')
    .slice(0, 180);
  return {
    stage,
    envExists: config?.envExists ?? false,
    envEmpty: config?.envEmpty ?? false,
    classification: config?.classification || 'missing',
    sdkConfigured: typeof require('@vercel/blob').put === 'function',
    errorCode: String(err.code || '').slice(0, 80),
    errorMessage: message,
  };
}

module.exports = {
  classifyReadWriteToken,
  getBlobAuthConfig,
  normalizeBlobStoreId,
  safeBlobDiagnostic,
};

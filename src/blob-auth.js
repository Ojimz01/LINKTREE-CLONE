function normalizeBlobStoreId(storeId) {
  return String(storeId || '').trim().replace(/^store_/i, '');
}

function classifyReadWriteToken(rawToken) {
  if (rawToken === undefined || rawToken === null) {
    return { classification: 'missing', valid: false };
  }
  const raw = String(rawToken);
  if (!raw.trim()) {
    return {
      classification: 'empty',
      valid: false,
      surroundingWhitespaceDetected: false,
      internalWhitespaceDetected: false,
      normalizationOccurred: false,
    };
  }
  const trimmed = raw.trim();
  const surroundingWhitespaceDetected = raw !== trimmed;
  const hiddenUnicodeDetected = /[\u200B\u200C\u200D\u2060]/.test(trimmed);
  const token = trimmed;
  const internalWhitespaceDetected = /\s/.test(token);
  const base = {
    surroundingWhitespaceDetected,
    internalWhitespaceDetected,
    normalizationOccurred: surroundingWhitespaceDetected,
  };
  if (/^[\"']|[\"']$/.test(token)) {
    return { ...base, classification: 'quoted', valid: false };
  }
  if (hiddenUnicodeDetected) {
    return { ...base, classification: 'hidden-unicode', valid: false };
  }
  if (internalWhitespaceDetected) {
    return { ...base, classification: 'whitespace', valid: false };
  }
  if (!token.startsWith('vercel_blob_rw_')) {
    return { ...base, classification: 'wrong-prefix', valid: false };
  }
  const parts = token.split('_');
  if (parts.length < 5 || parts[0] !== 'vercel' || parts[1] !== 'blob' || parts[2] !== 'rw') {
    return { ...base, classification: 'invalid-components', valid: false };
  }
  const storeId = parts[3];
  const secret = parts.slice(4).join('_');
  if (!storeId || !secret) {
    return { ...base, classification: 'missing-component', valid: false };
  }
  return {
    classification: 'structural',
    valid: true,
    token,
    storeId,
    secretLength: secret.length,
    ...base,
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
      surroundingWhitespaceDetected: classified.surroundingWhitespaceDetected ?? false,
      internalWhitespaceDetected: classified.internalWhitespaceDetected ?? false,
      normalizationOccurred: classified.normalizationOccurred ?? false,
      finalConfigurationPassedValidation: false,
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
      surroundingWhitespaceDetected: classified.surroundingWhitespaceDetected,
      internalWhitespaceDetected: classified.internalWhitespaceDetected,
      normalizationOccurred: classified.normalizationOccurred,
      finalConfigurationPassedValidation: false,
    };
  }

  return {
    token: classified.token,
    tokenStoreId: classified.storeId,
    classification: 'structural',
    envExists: true,
    envEmpty: false,
    surroundingWhitespaceDetected: classified.surroundingWhitespaceDetected,
    internalWhitespaceDetected: classified.internalWhitespaceDetected,
    normalizationOccurred: classified.normalizationOccurred,
    finalConfigurationPassedValidation: true,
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
    surroundingWhitespaceDetected: config?.surroundingWhitespaceDetected ?? false,
    internalWhitespaceDetected: config?.internalWhitespaceDetected ?? false,
    normalizationOccurred: config?.normalizationOccurred ?? false,
    finalConfigurationPassedValidation: config?.finalConfigurationPassedValidation ?? false,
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

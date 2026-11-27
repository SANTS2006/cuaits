import { randomUUID } from 'node:crypto';

const API = 'https://api.monime.io';
const VERSION = 'caph.2025-08-23';

export const toMinorUnits = (leone) => Math.round(Number(leone) * 100);

export const monimeReady = () => Boolean(process.env.MONIME_ACCESS_TOKEN && process.env.MONIME_SPACE_ID);

const headers = (idempotencyKey) => {
  const value = {
    Authorization: `Bearer ${process.env.MONIME_ACCESS_TOKEN}`,
    'Monime-Space-Id': process.env.MONIME_SPACE_ID,
    'Monime-Version': VERSION,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) value['Idempotency-Key'] = idempotencyKey;
  return value;
};

const monimeError = (data, fallback) => {
  const first = data?.errors?.[0]?.message || data?.error?.message || data?.message || data?.error;
  return typeof first === 'string' && first ? first : fallback;
};

export async function createCheckoutSession({ name, description, orderId, lineItems, successUrl, cancelUrl }) {
  const body = {
    name,
    description,
    successUrl,
    cancelUrl,
    reference: orderId,
    callbackState: orderId,
    lineItems,
    metadata: { orderId },
  };
  if (process.env.MONIME_FINANCIAL_ACCOUNT_ID) body.financialAccountId = process.env.MONIME_FINANCIAL_ACCOUNT_ID;
  const response = await fetch(`${API}/v1/checkout-sessions`, {
    method: 'POST',
    headers: headers(randomUUID()),
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(monimeError(data, 'Monime checkout could not be started.'));
    error.status = response.status;
    throw error;
  }
  return data.result || data;
}

export async function getCheckoutSession(id) {
  if (!id) return null;
  const response = await fetch(`${API}/v1/checkout-sessions/${encodeURIComponent(id)}`, { headers: headers() });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return null;
  return data.result || data;
}

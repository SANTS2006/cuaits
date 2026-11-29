/**
 * Phone and desktop notifications using standard Web Push. The signing keys come from VAPID_PUBLIC_KEY
 * and VAPID_PRIVATE_KEY, or are created once and kept in the database.
 */
import webpush from 'web-push';
import { createHash } from 'node:crypto';
import { store } from '../store.js';
import { appUrl } from '../lib/mailer.js';

/* Only the browsers' own push services are contacted, so a saved address cannot point the server elsewhere. */
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
export const isPushEndpoint = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.test(url.hostname);
  } catch { return false; }
};
export const endpointHash = (endpoint) => createHash('sha256').update(endpoint).digest('hex');

/* These can be personal, so the lock screen does not show their details. */
const PRIVATE_TYPES = new Set(['complaint', 'message', 'payment', 'account', 'id-card', 'donation', 'nomination']);

let keys;
export function vapidKeys() {
  keys = keys || (async () => {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
    const saved = (await store.all('pushKeys'))[0];
    if (saved) return saved;
    try { return await store.insert('pushKeys', { name: 'vapid', ...webpush.generateVAPIDKeys() }); }
    catch (error) {
      if (error.status !== 409) throw error;
      return (await store.all('pushKeys'))[0];
    }
  })().catch((error) => { keys = undefined; throw error; });
  return keys;
}

const contact = () => (process.env.EMAIL_FROM_ADDRESS ? `mailto:${process.env.EMAIL_FROM_ADDRESS}` : appUrl());

/** Sends a stored notification to every subscribed device of the people it is for. */
export async function pushNotification(item, isFor) {
  const subscriptions = await store.all('pushSubscriptions');
  if (!subscriptions.length) return;
  const accounts = new Map([...await store.all('admins'), ...await store.all('students')].map((a) => [a._id, a]));
  const { publicKey, privateKey } = await vapidKeys();
  const payload = JSON.stringify({
    title: item.title.slice(0, 100),
    body: PRIVATE_TYPES.has(item.type) ? 'Open CUAITS to read it.' : String(item.body || '').slice(0, 140),
    url: item.href || '/', tag: item.type === 'community' ? 'community' : item._id,
  });
  const targets = [];
  for (const sub of subscriptions) {
    const account = accounts.get(sub.accountId);
    // A password or role change ends old sessions, and their notifications with them.
    if (!account || (account.tokenVersion || 0) !== (sub.tokenVersion || 0)) await store.remove('pushSubscriptions', sub._id);
    else if (isFor(item, { type: sub.accountType, account })) targets.push(sub);
  }
  for (let i = 0; i < targets.length; i += 20) {
    await Promise.allSettled(targets.slice(i, i + 20).map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
          vapidDetails: { subject: contact(), publicKey, privateKey }, TTL: 24 * 60 * 60, timeout: 10000,
        });
      } catch (error) {
        // The device unsubscribed or the browser dropped the subscription.
        if ([404, 410].includes(error.statusCode)) await store.remove('pushSubscriptions', sub._id);
        else console.error('Push notification failed:', error.statusCode || error.message);
      }
    }));
  }
}

/**
 * Donations through Monime. Mobile money cannot be charged automatically, so a monthly or yearly
 * donation sends the donor a reminder with a link to pay again, which they can stop at any time.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { store } from '../store.js';
import { auth } from '../lib/session.js';
import { handle, phoneNumber, text, validate } from '../lib/validation.js';
import { createCheckoutSession, monimeReady, toMinorUnits } from '../monime.js';
import { appUrl, sendEmail } from '../lib/mailer.js';
import { cancelCheckout, cancelPending, syncCheckout } from '../services/payments.js';
import { receiveFile, saveFile } from '../services/storage.js';
import { donationFunds } from './payments.js';

export const FREQUENCIES = { once: 'One time', monthly: 'Every month', yearly: 'Every year' };
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** A link token for reminder emails; it can be rebuilt from the donation, so it is never stored. */
export const manageToken = (id) => createHmac('sha256', process.env.JWT_SECRET).update(`donation:${id}`).digest('hex');

const paid = (d) => d.status === 'paid';
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
const publicView = ({ _id, receipt, amount, status, customerName, frequency }) => ({ _id, receipt, amount, status, name: customerName, frequency });
const recognised = (d) => Boolean(d.photo) && !d.hidden;
/** Only people who chose to upload a picture are named in public. Amounts are never published. */
const publicDonor = (d) => (recognised(d) ? { name: d.customerName, photo: d.photo, date: d.paidAt } : { name: 'Anonymous donation', photo: '', date: d.paidAt });

const shape = z.object({
  name: text(100), email: z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.')), phone: phoneNumber,
  amount: z.coerce.number().min(1, 'The smallest donation is SLE 1.').max(1e6), frequency: z.enum(Object.keys(FREQUENCIES)),
  agree: z.enum(['true'], { error: 'Tick “I agree” to continue.' }), website: z.string().optional(),
  renewOf: z.string().max(80).optional(), renewToken: z.string().max(80).optional(),
});

/** Emails a payment reminder for each recurring donation whose next date has arrived. */
export async function sendDonationReminders(now = new Date()) {
  const all = await store.all('donations');
  for (const d of all) {
    if (!paid(d) || !d.paidAt || d.frequency === 'once' || d.recurringStopped) continue;
    // Once the donor pays again, the newer donation takes over the schedule.
    if (all.some((next) => next.renewOf === d._id && paid(next))) continue;
    const due = new Date(d.paidAt);
    const step = (d.remindersSent || 0) + 1;
    if (d.frequency === 'monthly') due.setMonth(due.getMonth() + step);
    else due.setFullYear(due.getFullYear() + step);
    // After three unanswered reminders no more are sent.
    if (due > now || step > 3) continue;
    const token = manageToken(d._id);
    try {
      await sendEmail({
        to: d.customerEmail, subject: 'Your CUAITS donation reminder',
        paragraphs: [`Hello ${d.customerName},`, `You chose to give ${d.frequency === 'monthly' ? 'every month' : 'every year'}. Thank you for supporting CUAITS. Use the button when you are ready to give again.`],
        button: { label: 'Give again', url: `${appUrl()}/donate?renew=${d._id}&token=${token}` },
        footnote: `To stop these reminders, open: ${appUrl()}/donate?stop=${d._id}&token=${token}`,
      });
      await store.update('donations', d._id, { remindersSent: step });
    } catch (error) { console.error('Donation reminder failed:', error.message); }
  }
}

export default function donationRoutes() {
  const router = Router();
  const startLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts. Try again later.' } });

  router.post('/donations', startLimit, receiveFile('photo', { kinds: ['image'], maxMb: 5 }), validate(shape), handle(async (req, res) => {
    if (req.body.website) return res.status(201).json({ redirectUrl: '' });
    if (!monimeReady()) return res.status(503).json({ message: 'Online payment is not available right now.' });
    const { name, email, phone, frequency, renewOf, renewToken } = req.body;
    const amount = Math.round(req.body.amount * 100) / 100;
    const previous = renewOf && renewToken && same(renewToken, manageToken(renewOf)) ? await store.get('donations', renewOf) : null;
    const photo = req.file ? await saveFile('donors', req.file.buffer, req.fileType) : previous?.photo || '';
    const accessKey = randomBytes(24).toString('hex');
    let donation = await store.insert('donations', {
      customerName: name, customerEmail: email, customerPhone: phone, amount, currency: 'SLE', frequency, photo, hidden: false,
      renewOf: previous?._id || '', status: 'pending', monimeStatus: '', paymentMethod: 'monime', productName: 'your donation to CUAITS',
      receipt: `DON-${Date.now().toString(36).toUpperCase()}`, accessHash: sha256(accessKey), checkoutSessionId: '', checkoutUrl: '', transactionRef: '', paidAt: null,
    });
    try {
      const back = `${appUrl()}/donate`;
      const session = await createCheckoutSession({
        name: 'CUAITS donation', description: `Donation ${donation.receipt}`, orderId: donation._id,
        successUrl: `${back}/thank-you?id=${donation._id}&key=${accessKey}`,
        cancelUrl: `${back}?cancelled=${donation._id}&key=${accessKey}`,
        lineItems: [{ type: 'custom', name: 'CUAITS donation', quantity: 1, price: { currency: 'SLE', value: toMinorUnits(amount) }, reference: donation._id.slice(0, 100) }],
      });
      donation = await store.update('donations', donation._id, { checkoutSessionId: session.id || '', checkoutUrl: session.redirectUrl || '', transactionRef: session.orderNumber || '' });
      return res.status(201).json({ redirectUrl: donation.checkoutUrl });
    } catch (error) {
      console.error('Donation checkout failed:', error.message);
      await cancelPending('donations', donation, 'failed');
      return res.status(502).json({ message: 'Monime checkout could not be started. Please try again.' });
    }
  }));

  const owned = handle(async (req, res, next) => {
    const donation = await store.get('donations', req.params.id);
    if (!donation || !same(sha256(String(req.body?.key || '')), donation.accessHash || '')) return res.status(404).json({ message: 'Donation not found.' });
    req.donation = donation;
    return next();
  });
  router.post('/donations/:id/verify', owned, handle(async (req, res) => res.json({ data: publicView(await syncCheckout('donations', req.donation)) })));
  router.post('/donations/:id/cancel', owned, handle(async (req, res) => res.json({ data: publicView(await cancelCheckout('donations', req.donation)) })));

  const reminderLink = handle(async (req, res, next) => {
    const token = String(req.body?.token || '');
    const donation = same(token, manageToken(req.params.id)) ? await store.get('donations', req.params.id) : null;
    if (!donation) return res.status(404).json({ message: 'This link is not valid.' });
    req.donation = donation;
    return next();
  });
  router.post('/donations/:id/renew-details', reminderLink, (req, res) => {
    const d = req.donation;
    res.json({ data: { name: d.customerName, email: d.customerEmail, phone: d.customerPhone, amount: d.amount, frequency: d.frequency } });
  });
  router.post('/donations/:id/stop', reminderLink, handle(async (req, res) => {
    await store.update('donations', req.donation._id, { recurringStopped: true });
    res.json({ message: 'You will not receive any more donation reminders.' });
  }));

  router.get('/donation-wall', handle(async (req, res) => {
    const done = (await store.all('donations')).filter(paid);
    // Recognised donors are ordered by their total, highest first. The totals stay private.
    const totals = new Map();
    for (const d of done.filter(recognised)) {
      const entry = totals.get(d.customerEmail) || { total: 0, name: d.customerName, photo: d.photo };
      totals.set(d.customerEmail, { total: entry.total + d.amount, name: d.customerName, photo: d.photo });
    }
    res.json({
      donors: [...totals.values()].sort((a, b) => b.total - a.total).map(({ name, photo }) => ({ name, photo })),
      anonymous: done.filter((d) => !recognised(d)).sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt)).slice(0, 60).map(publicDonor),
      recent: [...done].sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt)).slice(0, 8).map(publicDonor),
    });
  }));

  router.get('/donations', auth, handle(async (req, res) => {
    const data = (await store.all('donations')).sort(newest).map(({ accessHash, ...d }) => d);
    res.json({ data, ...(await donationFunds()), canManage: req.admin.role === 'super-admin' });
  }));
  router.patch('/donations/:id', auth, validate(z.object({ hidden: z.boolean().optional(), recurringStopped: z.boolean().optional() })), handle(async (req, res) => {
    const data = await store.update('donations', req.params.id, req.body);
    return data ? res.json({ data: { _id: data._id } }) : res.status(404).json({ message: 'Not found.' });
  }));

  return router;
}

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { store } from '../store.js';
import { createCheckoutSession, monimeReady, toMinorUnits } from '../monime.js';
import { handle, phoneNumber, text, universityEmail, validate } from '../lib/validation.js';
import { auth, readSession } from '../lib/session.js';
import { appUrl } from '../lib/mailer.js';
import { cancelCheckout, cancelPending, markPaid, releaseStock, syncCheckout } from '../services/payments.js';
import { notify } from '../services/notifications.js';

const sha256 = (value) => createHash('sha256').update(String(value)).digest('hex');
const matches = (order, key) => Boolean(order?.accessHash && key)
  && timingSafeEqual(Buffer.from(order.accessHash, 'hex'), Buffer.from(sha256(key), 'hex'));
const publicOrder = ({ accessHash, adminNotes, history, ...order }) => order;
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
const logEntry = (action, by) => ({ action, by, at: new Date().toISOString() });

/** Allowed manual status changes. Anything else is refused. */
const MOVES = { pending: ['paid', 'cancelled'], paid: ['fulfilled', 'refunded'], fulfilled: ['refunded'], cancelled: [], refunded: [] };

export function summarise(orders) {
  const sold = orders.filter((o) => ['paid', 'fulfilled'].includes(o.status));
  const sum = (list) => list.reduce((total, o) => total + Number(o.amount || 0), 0);
  const byStatus = Object.fromEntries(Object.keys(MOVES).map((s) => [s, orders.filter((o) => o.status === s).length]));
  const products = new Map();
  const months = new Map();
  for (const order of sold) {
    const product = products.get(order.productName) || { name: order.productName, units: 0, revenue: 0 };
    product.units += Number(order.quantity);
    product.revenue += Number(order.amount);
    products.set(order.productName, product);
    const month = String(order.paidAt || order.createdAt).slice(0, 7);
    months.set(month, (months.get(month) || 0) + Number(order.amount));
  }
  return {
    totalOrders: orders.length,
    revenue: sum(sold),
    pendingValue: sum(orders.filter((o) => o.status === 'pending')),
    refundedValue: sum(orders.filter((o) => o.status === 'refunded')),
    unitsSold: sold.reduce((total, o) => total + Number(o.quantity), 0),
    byStatus,
    topProducts: [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10),
    monthly: [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([month, revenue]) => ({ month, revenue })),
  };
}

export default function shopRoutes() {
  const router = Router();
  const orderLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many orders. Try again later.' } });

  router.get('/shop/config', (req, res) => res.json({ currency: 'SLE', provider: 'monime', checkoutEnabled: monimeReady() }));

  router.post('/shop/orders', orderLimit, validate(z.object({
    productId: text(80),
    quantity: z.coerce.number().int().min(1).max(20),
    customerName: text(120),
    customerEmail: universityEmail,
    customerPhone: phoneNumber,
  })), handle(async (req, res) => {
    if (!monimeReady()) return res.status(503).json({ message: 'Online payment is not available right now.' });
    const session = await readSession(req);
    const student = session?.type === 'student' ? session.account : null;
    const product = await store.get('products', req.body.productId);
    if (!product || product.availability === 'hidden') return res.status(404).json({ message: 'This product is not available.' });
    const { quantity } = req.body;
    // Stock is reserved atomically so two buyers can never take the last item.
    if (!(await store.adjust('products', product._id, 'stock', -quantity))) return res.status(400).json({ message: 'Not enough stock for this product.' });
    const unitPrice = Number(product.price);
    const accessKey = randomBytes(24).toString('hex');
    let order;
    try {
      order = await store.insert('orders', {
        productId: product._id, productName: product.name, quantity, unitPrice,
        amount: Math.round(unitPrice * quantity * 100) / 100, currency: 'SLE', paymentMethod: 'monime',
        receipt: `CUAITS-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        status: 'pending', monimeStatus: '', transactionRef: '', checkoutSessionId: '', checkoutUrl: '',
        customerName: req.body.customerName, customerEmail: req.body.customerEmail, customerPhone: req.body.customerPhone,
        studentRef: student?._id || '', studentName: student?.fullName || req.body.customerName,
        studentId: student?.studentId || '', studentEmail: student?.email || req.body.customerEmail,
        payerPhone: req.body.customerPhone, paidAt: null, confirmedAt: null, confirmedBy: '', adminNotes: '',
        accessHash: sha256(accessKey), history: [logEntry('Order placed', req.body.customerEmail)],
      });
      const back = `${appUrl()}/shop/checkout?orderId=${order._id}&key=${accessKey}`;
      const checkout = await createCheckoutSession({
        name: `CUAITS ${product.name}`.slice(0, 150),
        description: `${quantity} x ${product.name} (${order.receipt})`.slice(0, 1000),
        orderId: order._id,
        successUrl: `${back}&result=success`,
        cancelUrl: `${back}&result=cancelled`,
        lineItems: [{
          type: 'custom', name: String(product.name).slice(0, 100), quantity,
          price: { currency: 'SLE', value: toMinorUnits(unitPrice) },
          reference: product._id.slice(0, 100), description: String(product.description || product.name).slice(0, 100),
        }],
      });
      if (!checkout?.redirectUrl) throw new Error('Monime did not return a checkout link.');
      order = await store.update('orders', order._id, { checkoutSessionId: checkout.id, checkoutUrl: checkout.redirectUrl, transactionRef: checkout.orderNumber || '' });
    } catch (error) {
      if (order) await store.remove('orders', order._id);
      await releaseStock({ productId: product._id, quantity });
      console.error('Checkout could not be started:', error.message);
      return res.status(502).json({ message: 'Monime checkout could not be started. Please try again.' });
    }
    await notify({ audience: 'admins', type: 'order', title: 'New shop order', body: `${order.customerName} ordered ${quantity} x ${product.name}.`, href: '/admin/orders', refId: order._id });
    res.status(201).json({ data: publicOrder(order), accessKey, redirectUrl: order.checkoutUrl });
  }));

  /** Guests prove ownership with the secret key from their checkout link; students with their session. */
  const ownOrder = handle(async (req, res, next) => {
    const order = await store.get('orders', req.params.id);
    const session = await readSession(req);
    const isOwner = order && (matches(order, req.body?.key) || (session?.type === 'student' && order.studentRef === session.account._id));
    if (!isOwner) return res.status(404).json({ message: 'Order not found.' });
    req.order = order;
    next();
  });
  router.post('/shop/orders/:id/verify', ownOrder, handle(async (req, res) => res.json({ data: publicOrder(await syncCheckout('orders', req.order)) })));
  router.post('/shop/orders/:id/cancel', ownOrder, handle(async (req, res) => res.json({ data: publicOrder(await cancelCheckout('orders', req.order)) })));

  router.get('/orders', auth, handle(async (req, res) => res.json({ data: (await store.all('orders')).sort(newest).map(({ accessHash, ...order }) => order) })));
  router.get('/orders/summary', auth, handle(async (req, res) => res.json({ data: summarise(await store.all('orders')) })));

  router.patch('/orders/:id', auth, validate(z.object({
    status: z.enum(['pending', 'paid', 'fulfilled', 'cancelled', 'refunded']).optional(),
    adminNotes: z.string().max(2000).optional(),
  })), handle(async (req, res) => {
    let order = await store.get('orders', req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    const { status, adminNotes } = req.body;
    const by = req.admin.name || req.admin.email;
    if (status === 'refunded' && order.status !== 'refunded') return res.status(400).json({ message: 'Use the Refund button so the money is returned and recorded.' });
    if (status && status !== order.status) {
      if (!MOVES[order.status]?.includes(status)) return res.status(400).json({ message: `A ${order.status} order cannot be marked ${status}.` });
      const from = order.status;
      if (status === 'paid') order = await markPaid('orders', order, { confirmedBy: by });
      else if (from === 'pending') order = await cancelPending('orders', order, 'cancelled');
      else {
        const moved = await store.transition('orders', order._id, from, { status });
        if (!moved) return res.status(409).json({ message: 'This order changed. Refresh and try again.' });
        if (status === 'refunded') await releaseStock(moved);
        order = moved;
      }
      order = await store.update('orders', order._id, { history: [...(order.history || []), logEntry(`Marked ${status}`, by)] });
    }
    if (adminNotes !== undefined) order = await store.update('orders', order._id, { adminNotes });
    const { accessHash, ...data } = order;
    res.json({ data });
  }));

  router.get('/student/orders', handle(async (req, res) => {
    const session = await readSession(req);
    if (session?.type !== 'student') return res.status(401).json({ message: 'Student authentication required.' });
    res.json({ data: (await store.all('orders')).filter((o) => o.studentRef === session.account._id).sort(newest).map(publicOrder) });
  }));

  return router;
}

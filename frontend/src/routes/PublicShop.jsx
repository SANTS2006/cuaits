/** Public shop with Monime checkout, open to guests and signed-in students. */
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FaCheckCircle, FaClock, FaSearch, FaShoppingBag, FaTimesCircle, FaShieldAlt } from "react-icons/fa";
import { api, mediaUrl, post } from "../lib/api";
import { getUser } from "../lib/session";
import { isUniversityEmail, EMAIL_NOTE } from "../lib/validate";
import { useSeo } from "../lib/seo";
import { Badge, Button, EmptyState, Input, Modal, SkeletonCard, useToast } from "../components/UI";
import { PageLoader } from "../components/Loaders";

export const money = (value) => `Le ${Number(value || 0).toLocaleString()}`;

export default function PublicShop() {
  useSeo({ title: "Shop", description: "Buy official CUAITS merchandise and pay securely with Monime." });
  const toast = useToast();
  const student = getUser("student");
  const [products, setProducts] = useState(null);
  const [checkoutEnabled, setCheckoutEnabled] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [buying, setBuying] = useState(null);
  const [form, setForm] = useState({ quantity: 1, customerName: student?.fullName || "", customerEmail: student?.email || "", customerPhone: student?.phone || "" });
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    api("/products").then((x) => setProducts((x.data || []).filter((p) => p.availability !== "hidden")))
      .catch((err) => { setLoadError(err.message); setProducts([]); });
    api("/shop/config").then((x) => setCheckoutEnabled(x.checkoutEnabled)).catch(() => {});
  }, []);

  const categories = useMemo(() => ["All", ...new Set((products || []).map((p) => p.category))], [products]);
  const visible = (products || []).filter((p) => (category === "All" || p.category === category)
    && [p.name, p.category, p.description].join(" ").toLowerCase().includes(search.trim().toLowerCase()));

  const pay = async (event) => {
    event.preventDefault();
    if (!isUniversityEmail(form.customerEmail)) return toast.error(EMAIL_NOTE);
    setBusy(true);
    try {
      const result = await post("/shop/orders", { ...form, productId: buying._id, quantity: Number(form.quantity) });
      // Remembered so this browser can check the order again later.
      localStorage.setItem("cuaits_last_order", JSON.stringify({ id: result.data._id, key: result.accessKey }));
      window.location.assign(result.redirectUrl);
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <main className="site-page">
      <header className="page-hero">
        <div className="container">
          <span className="page-hero-eyebrow">CUAITS SHOP</span>
          <h1>Official association merchandise</h1>
          <p>Choose an item and pay securely with Orange Money, AfriMoney, card or bank through Monime.</p>
        </div>
      </header>
      <section className="container page-section">
        <div className="shop-toolbar">
          <label className="shop-search">
            <FaSearch aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter the product you are looking for" aria-label="Search products" />
          </label>
          <div className="chip-row">
            {categories.map((c) => <button key={c} type="button" className={`chip ${category === c ? "is-active" : ""}`} onClick={() => setCategory(c)}>{c}</button>)}
          </div>
        </div>
        {!checkoutEnabled && <p className="site-note">Online payment is unavailable right now. Please check back soon.</p>}
        {loadError && <p className="site-note" role="alert">{loadError}</p>}
        {!products ? (
          <div className="card-grid">{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</div>
        ) : visible.length === 0 ? (
          <EmptyState icon={<FaShoppingBag />} title="No products to show" description="New items will appear here when they are published." />
        ) : (
          <div className="card-grid">
            {visible.map((p) => (
              <article className="modern-card" key={p._id} data-reveal>
                <div className="modern-card-media">{p.image ? <img src={mediaUrl(p.image)} alt={p.name} loading="lazy" /> : <FaShoppingBag aria-hidden="true" />}</div>
                <div className="modern-card-body">
                  <div className="modern-card-meta">
                    <span>{p.category}</span>
                    <Badge variant={p.stock > 0 ? "success" : "default"}>{p.stock > 0 ? `${p.stock} left` : "Sold out"}</Badge>
                  </div>
                  <h2>{p.name}</h2>
                  <p>{p.description}</p>
                  <div className="modern-card-footer">
                    <strong>{money(p.price)}</strong>
                    <Button size="sm" disabled={p.stock < 1 || !checkoutEnabled} onClick={() => { setBuying(p); setForm((f) => ({ ...f, quantity: 1 })); }}>Buy now</Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <Modal open={Boolean(buying)} onClose={() => !busy && setBuying(null)} title={buying ? `Order ${buying.name}` : ""}>
        {buying && (
          <form onSubmit={pay} className="stack-form">
            <Input id="qty" label="Quantity" type="number" min="1" max={Math.min(20, buying.stock)} required value={form.quantity} onChange={set("quantity")} />
            <Input id="cname" label="Full name" required maxLength={120} autoComplete="name" value={form.customerName} onChange={set("customerName")} />
            <Input id="cemail" label="University email" type="email" required autoComplete="email" value={form.customerEmail} onChange={set("customerEmail")} />
            <Input id="cphone" label="Phone number" type="tel" required autoComplete="tel" value={form.customerPhone} onChange={set("customerPhone")} />
            <p className="site-note"><FaShieldAlt aria-hidden="true" /> You will be taken to Monime to pay exactly <strong>{money(buying.price * (Number(form.quantity) || 1))}</strong>.</p>
            <Button type="submit" block loading={busy}>{busy ? "Opening Monime…" : "Continue to payment"}</Button>
          </form>
        )}
      </Modal>
    </main>
  );
}

/** Where Monime returns the buyer. The status always comes from the server, never from the URL. */
export function ShopCheckout() {
  useSeo({ title: "Order status", noindex: true });
  const [params] = useSearchParams();
  const orderId = params.get("orderId");
  const key = params.get("key");
  const cancelled = params.get("result") === "cancelled";
  const [state, setState] = useState({ loading: Boolean(orderId), order: null, error: orderId ? "" : "No order was selected." });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!orderId) return;
    let alive = true;
    post(`/shop/orders/${encodeURIComponent(orderId)}/${cancelled && attempt === 0 ? "cancel" : "verify"}`, { key })
      .then((x) => alive && setState({ loading: false, order: x.data, error: "" }))
      .catch((err) => alive && setState({ loading: false, order: null, error: err.message }));
    return () => { alive = false; };
  }, [orderId, key, cancelled, attempt]);

  const order = state.order;
  const paid = order && ["paid", "fulfilled"].includes(order.status);
  const stopped = order && ["cancelled", "refunded"].includes(order.status);
  return (
    <main className="site-page">
      <section className="container page-section checkout-status">
        {state.loading ? <PageLoader label="Checking your payment with Monime…" /> : !order ? (
          <EmptyState icon={<FaTimesCircle />} title="We could not open this order" description={state.error} />
        ) : (
          <article className="status-card">
            <span className={`status-icon ${paid ? "is-good" : stopped ? "is-bad" : ""}`}>{paid ? <FaCheckCircle /> : stopped ? <FaTimesCircle /> : <FaClock />}</span>
            <h1>{paid ? "Payment confirmed" : stopped ? `Order ${order.status}` : "Waiting for payment"}</h1>
            <p>{paid ? "Thank you. A receipt has been sent to your email." : stopped ? "No payment was recorded for this order." : "Monime has not confirmed the payment yet. This can take a moment."}</p>
            <dl>
              <div><dt>Receipt</dt><dd>{order.receipt}</dd></div>
              <div><dt>Item</dt><dd>{order.quantity} × {order.productName}</dd></div>
              <div><dt>Total</dt><dd>{money(order.amount)}</dd></div>
            </dl>
            <div className="status-actions">
              {!paid && !stopped && <>
                <Button onClick={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }}>Check again</Button>
                {order.checkoutUrl && <a className="ui-btn ui-btn-outline ui-btn-md" href={order.checkoutUrl}>Return to payment</a>}
              </>}
              <Link className="ui-btn ui-btn-outline ui-btn-md" to="/shop">Back to shop</Link>
            </div>
          </article>
        )}
      </section>
    </main>
  );
}

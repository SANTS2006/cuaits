/** Quiz opens for active members who have paid the one-time fee. The server checks this too. */
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowRight, Clock, CreditCard, Lock, RefreshCw } from "lucide-react";
import { api, post } from "../lib/api";
import { getRole } from "../lib/session";
import { PageLoader } from "./Loaders";
import { Button, useToast } from "./UI";

const Notice = ({ icon: Icon, title, children }) => (
  <div className="members-lock">
    <span><Icon size={34} aria-hidden="true" /></span>
    <h2>{title}</h2>
    {children}
  </div>
);

export function QuizGate({ children }) {
  const toast = useToast();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const [access, setAccess] = useState(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const membership = getRole() === "admin" ? "/admin/membership" : "/dashboard/membership";

  const load = useCallback(() => api("/quiz-access")
    .then((x) => { setAccess(x); setFailed(""); return x; })
    .catch((error) => setFailed(error.message)), []);

  // Returning from a cancelled Monime checkout closes that attempt; Monime is asked first.
  useEffect(() => {
    const cancelled = params.get("checkout") === "cancelled" && params.get("feeId");
    const first = cancelled
      ? api(`/student/form-fees/${encodeURIComponent(cancelled)}/cancel`, { method: "POST" }).catch(() => {})
      : Promise.resolve();
    first.then(load).then(() => { if (cancelled) setParams({}, { replace: true }); });
  }, [load, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    setBusy(true);
    try {
      const result = await post("/quiz-access/pay");
      if (result.redirectUrl) { window.location.assign(result.redirectUrl); return; }
      await load();
    } catch (error) { toast.error(error.message); await load(); }
    setBusy(false);
  };

  const check = async () => {
    setBusy(true);
    try { await api(`/student/form-fees/${access.payment._id}/verify`, { method: "POST" }); await load(); }
    catch (error) { toast.error(error.message); }
    setBusy(false);
  };

  if (!access) return failed ? <p className="quiz-error">{failed}</p> : <PageLoader label="Checking your quiz access…" />;
  if (access.state === "open") return children;

  if (access.state === "unavailable") {
    return <Notice icon={Clock} title="Quiz is not available right now"><p>Please check again later. You will be able to use it once the executives open it.</p></Notice>;
  }
  if (access.state === "membership") {
    return (
      <Notice icon={Lock} title="Quiz is for active members">
        <p>Purchase the membership form, fill it in, submit it and get your ID card. Then pay the one-time quiz fee to start practising.</p>
        <Link className="ui-btn ui-btn-primary ui-btn-lg" to={membership}><span>Get my membership</span> <ArrowRight size={18} /></Link>
      </Notice>
    );
  }
  const waiting = access.payment?.status === "pending";
  return (
    <Notice icon={CreditCard} title="Open Quiz with a one-time payment">
      <p>Turn your lecture notes into practice questions, get them marked and see how to improve. You pay only once.</p>
      <div className="quiz-fee">SLE {Number(access.price).toLocaleString()}</div>
      {!access.checkoutEnabled && <p className="quiz-error">Online payment is not available right now.</p>}
      <div className="quiz-actions" style={{ justifyContent: "center" }}>
        <Button onClick={pay} disabled={busy || !access.checkoutEnabled}>{waiting ? "Continue payment" : "Pay with Monime"}</Button>
        {waiting && <Button variant="outline" icon={<RefreshCw size={15} />} onClick={check} disabled={busy}>I have paid, check again</Button>}
      </div>
      {waiting && <p className="text-muted">If you already paid, do not pay again. Check again in a moment.</p>}
    </Notice>
  );
}

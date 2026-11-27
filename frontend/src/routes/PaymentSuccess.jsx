/** Where Monime returns a student after paying. The payment is confirmed with the server, never assumed. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CircleCheck, Clock, RefreshCw, TriangleAlert } from "lucide-react";
import { studentApi } from "../lib/api";
import { LogoSpinner } from "../components/Loaders";

export default function PaymentSuccess() {
  const [params] = useSearchParams();
  const feeId = params.get("feeId") || "";
  const [state, setState] = useState({ loading: true, fee: null, error: "" });
  const tries = useRef(0);

  const check = useCallback(() => studentApi(`/student/form-fees/${encodeURIComponent(feeId)}/verify`, { method: "POST" })
    .then((x) => { setState({ loading: false, fee: x.data, error: "" }); return x.data; })
    .catch((err) => setState({ loading: false, fee: null, error: err.message })), [feeId]);

  useEffect(() => {
    let timer;
    let alive = true;
    // Monime can take a few seconds to report the payment, so it is checked a few times.
    const poll = async () => {
      const fee = await check();
      tries.current += 1;
      if (alive && fee?.status === "pending" && tries.current < 6) timer = setTimeout(poll, 4000);
    };
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [check]);

  const { loading, fee, error } = state;
  const paid = fee?.status === "paid";
  const card = fee?.purpose === "idCard";
  return (
    <main className="payment-result">
      <div className="payment-result-card" role="status">
        {loading ? <><LogoSpinner size={48} /><h1>Confirming your payment…</h1></> : paid ? (
          <>
            <span className="payment-result-icon is-success"><CircleCheck size={44} aria-hidden="true" /></span>
            <h1>Payment successful</h1>
            <p>We received your payment of <strong>SLE {Number(fee.amount).toLocaleString()}</strong> for {fee.title || "CUAITS"}.</p>
            <dl><div><dt>Receipt number</dt><dd>{fee.receipt}</dd></div></dl>
            <Link className="ui-btn ui-btn-primary ui-btn-lg" to="/dashboard/membership">
              <span>{card ? "Go to my membership" : "Fill the registration form"}</span> <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </>
        ) : (
          <>
            <span className="payment-result-icon is-waiting">{error ? <TriangleAlert size={40} aria-hidden="true" /> : <Clock size={40} aria-hidden="true" />}</span>
            <h1>{error ? "We could not check this payment" : fee?.status === "pending" ? "Waiting for Monime" : "This payment was not completed"}</h1>
            <p>{error || (fee?.status === "pending" ? "Monime has not confirmed the payment yet. Do not pay again; check once more in a moment." : "No successful payment was found for this receipt.")}</p>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-md" onClick={check}><RefreshCw size={16} aria-hidden="true" /> <span>Check again</span></button>
          </>
        )}
        {!loading && <Link to="/dashboard" className="payment-result-back">Back to dashboard</Link>}
      </div>
    </main>
  );
}

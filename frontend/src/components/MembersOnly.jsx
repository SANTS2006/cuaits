/** Shows members-only pages to active members; others are told how to become one. The server checks too. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Lock } from "lucide-react";
import { api } from "../lib/api";
import { getRole } from "../lib/session";
import { PageLoader } from "./Loaders";

export function MembersOnly({ feature, children }) {
  const executive = getRole() === "admin";
  const [state, setState] = useState(executive ? "allowed" : "checking");
  useEffect(() => {
    if (executive) return;
    api("/auth/student/me")
      .then(({ student }) => setState(student.membershipStatus === "active" && student.memberNumber ? "allowed" : "locked"))
      .catch(() => setState("locked"));
  }, [executive]);
  if (state === "checking") return <PageLoader label="Checking your membership…" />;
  if (state === "allowed") return children;
  return (
    <div className="members-lock">
      <span><Lock size={34} aria-hidden="true" /></span>
      <h2>{feature} is for active members</h2>
      <p>You cannot access this because you do not have an active membership. Purchase the membership form, fill it in, submit it and get your ID card. You will then have full access to past questions and the community.</p>
      <Link className="ui-btn ui-btn-primary ui-btn-lg" to="/dashboard/membership"><span>Get my membership</span> <ArrowRight size={18} /></Link>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { MemberIdCard } from "../components/MemberIdCard";
import logo from "../assets/cuaits logo.jpeg";

export default function VerifyMember() {
  const { memberNumber } = useParams();
  const [state, setState] = useState({ loading: true, member: null, error: "" });

  useEffect(() => {
    let active = true;
    api(`/members/verify/${encodeURIComponent(memberNumber || "")}`)
      .then((res) => { if (active) setState({ loading: false, member: res.data, error: "" }); })
      .catch((err) => { if (active) setState({ loading: false, member: null, error: err.message || "This membership ID could not be verified." }); });
    return () => { active = false; };
  }, [memberNumber]);

  return (
    <main className="verify-page">
      <div className="verify-card">
        <Link to="/" className="verify-brand">
          <img src={logo} alt="" />
          <span>CUAITS member verification</span>
        </Link>
        {state.loading ? <p>Checking this membership ID…</p> : state.member ? (
          <>
            <p className="verify-ok">This is a valid CUAITS membership card.</p>
            <MemberIdCard student={state.member} />
            {state.member.photo ? <p className="text-muted">Photo on file is shown on the card.</p> : null}
          </>
        ) : (
          <p className="verify-bad">{state.error}</p>
        )}
      </div>
    </main>
  );
}

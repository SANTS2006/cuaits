/** The sitting executive first, then past terms browsable by academic year. */
import { useEffect, useState } from "react";
import { FaArrowLeft, FaChevronRight, FaHistory, FaUserTie, FaUsers } from "react-icons/fa";
import { api, mediaUrl } from "../lib/api";
import { useSeo } from "../lib/seo";
import { EmptyState, SkeletonProfile } from "../components/UI";
import { PageHero } from "./Public";

/** Tilts a card in 3D towards the pointer. */
const tilt = (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--ry", `${((event.clientX - box.left) / box.width - 0.5) * 14}deg`);
  event.currentTarget.style.setProperty("--rx", `${(0.5 - (event.clientY - box.top) / box.height) * 14}deg`);
};
const untilt = (event) => {
  event.currentTarget.style.setProperty("--rx", "0deg");
  event.currentTarget.style.setProperty("--ry", "0deg");
};

function Person({ person, lead }) {
  return (
    <article className={`exec-card ${lead ? "is-lead" : ""}`} onMouseMove={tilt} onMouseLeave={untilt} data-reveal>
      <div className="exec-photo">
        {person.photo ? <img src={mediaUrl(person.photo)} alt={person.name} loading="lazy" /> : <FaUserTie aria-hidden="true" />}
      </div>
      <span className="exec-position">{person.position}</span>
      <h3>{person.name}</h3>
      {person.bio && <p>{person.bio}</p>}
    </article>
  );
}

/** An organisation chart: the first in rank leads, everyone else branches beneath. */
function OrgChart({ members }) {
  const [head, ...rest] = members;
  return (
    <div className="org-chart">
      <div className="org-head"><Person person={head} lead /></div>
      {rest.length > 0 && <div className="org-branches">{rest.map((p) => <div className="org-node" key={p._id}><Person person={p} /></div>)}</div>}
    </div>
  );
}

export default function Leadership() {
  useSeo({ title: "Leadership", description: "Meet the CUAITS executives, past and present." });
  const [state, setState] = useState({ loading: true, current: [], history: [], error: "" });
  const [year, setYear] = useState("");

  useEffect(() => {
    Promise.all([api("/leadership"), api("/leadership/history")])
      .then(([current, history]) => setState({ loading: false, current: current.data || [], history: history.data || [], error: "" }))
      .catch((err) => setState({ loading: false, current: [], history: [], error: err.message }));
  }, []);

  const selected = state.history.find((term) => term.academicYear === year);
  const members = selected ? selected.members : state.current;
  const currentYear = state.current[0]?.academicYear;
  const largest = Math.max(1, ...state.history.map((t) => t.members.length), state.current.length);

  return (
    <main className="site-page">
      <PageHero title="Leadership" eyebrow="MEET THE TEAM">
        <p>The student leaders serving the CUAITS community, and those who served before them.</p>
      </PageHero>
      <section className="container page-section">
        {selected && <button type="button" className="detail-back" onClick={() => setYear("")}><FaArrowLeft aria-hidden="true" /> Back to the current executives</button>}
        <h2 className="section-title">
          {selected ? `Executives, ${selected.academicYear}` : `Current executives${currentYear ? `, ${currentYear}` : ""}`}
        </h2>
        {state.loading ? <div className="card-grid">{[0, 1, 2].map((i) => <SkeletonProfile key={i} />)}</div>
          : state.error ? <EmptyState icon={<FaUsers />} title="Could not load leadership" description={state.error} />
          : members.length ? <OrgChart key={year || "current"} members={members} />
          : <EmptyState icon={<FaUsers />} title="The new executive team will be announced soon" description="Profiles appear here once published." />}

        {state.history.length > 0 && (
          <>
            <h2 className="section-title"><FaHistory aria-hidden="true" /> Executive history</h2>
            <p className="section-lead">Select an academic year to see its executives. The bars show the size of each team.</p>
            <ol className="history-chart">
              {state.history.map((term) => (
                <li key={term.academicYear}>
                  <button type="button" className={year === term.academicYear ? "is-active" : ""} onClick={() => { setYear(term.academicYear); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    <strong>{term.academicYear}</strong>
                    <span className="history-bar"><span style={{ width: `${(term.members.length / largest) * 100}%` }} /></span>
                    <small>{term.members.length} {term.members.length === 1 ? "executive" : "executives"}</small>
                    <FaChevronRight aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </main>
  );
}

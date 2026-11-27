/** Pieces shared by the executive and student voting screens. */
import { Link } from "react-router-dom";
import { ArrowRight, Building2, CalendarClock, Users, Vote } from "lucide-react";
import { mediaUrl } from "../lib/api";

const when = (value) => new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function closingText(election) {
  if (!election.closesAt) return election.open ? "Open until the executives close it." : "Voting is not open.";
  if (election.open) return `Voting closes ${when(election.closesAt)}.`;
  return new Date(election.closesAt) <= new Date() ? `Voting closed ${when(election.closesAt)}.` : "Voting is not open.";
}

/** Candidates grouped by the position they are running for, in the order they were added. */
export function byPosition(candidates) {
  const groups = new Map();
  for (const c of candidates) groups.set(c.position, [...(groups.get(c.position) || []), c]);
  return [...groups.entries()];
}

export function ElectionResults({ election }) {
  const count = (id) => election.results?.find((r) => r.candidateId === id)?.votes || 0;
  return byPosition(election.candidates).map(([position, candidates]) => {
    const total = candidates.reduce((sum, c) => sum + count(c.id), 0);
    return (
      <div key={position} className="result-group">
        {position && <h4>{position}</h4>}
        {[...candidates].sort((a, b) => count(b.id) - count(a.id)).map((c) => {
          const percent = total ? Math.round((count(c.id) / total) * 100) : 0;
          return (
            <div key={c.id} className="result-row">
              <img src={mediaUrl(c.photo)} alt="" />
              <div>
                <p><strong>{c.name}</strong><span>{count(c.id)} {count(c.id) === 1 ? "vote" : "votes"} · {percent}%</span></p>
                <span className="result-bar"><span style={{ width: `${percent}%` }} /></span>
              </div>
            </div>
          );
        })}
      </div>
    );
  });
}

/** One election in a Bootstrap card. `status` is { label, tone: "open" | "done" | "closed" }. */
export function ElectionCard({ election, status, to, action, primary = true }) {
  const { candidates } = election;
  const stats = [
    [Users, candidates.length, candidates.length === 1 ? "Candidate" : "Candidates"],
    ...(election.totalVotes === undefined ? [] : [[Vote, election.totalVotes, election.totalVotes === 1 ? "Vote" : "Votes"]]),
  ];
  return (
    <div className="col">
      <article className={`card h-100 election-card is-${status.tone}`}>
        <div className="card-header election-card-banner">
          <span className="election-card-icon"><Vote size={24} aria-hidden="true" /></span>
          <span className="badge rounded-pill election-card-status"><i aria-hidden="true" /> {status.label}</span>
        </div>
        <div className="card-body d-flex flex-column">
          <h3 className="card-title election-card-title">{election.title}</h3>
          <p className="card-subtitle election-card-department"><Building2 size={15} aria-hidden="true" /> {election.department}</p>
          {election.description && <p className="card-text election-card-description">{election.description}</p>}
          <div className="election-card-stats">
            {stats.map(([Icon, value, label]) => (
              <div key={label}><Icon size={17} aria-hidden="true" /><strong>{value}</strong><span>{label}</span></div>
            ))}
          </div>
          {candidates.length > 0 && (
            <div className="election-card-faces">
              {candidates.slice(0, 5).map((c) => <img key={c.id} src={mediaUrl(c.photo)} alt={c.name} title={c.name} loading="lazy" />)}
              {candidates.length > 5 && <span>+{candidates.length - 5}</span>}
            </div>
          )}
          <p className="election-card-closing mt-auto"><CalendarClock size={15} aria-hidden="true" /> {closingText(election)}</p>
        </div>
        <div className="card-footer">
          <Link className={`btn w-100 election-card-button ${primary ? "is-primary" : ""}`} to={to}>{action} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </article>
    </div>
  );
}

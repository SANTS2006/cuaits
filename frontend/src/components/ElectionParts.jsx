/** Pieces shared by the executive and student voting screens. */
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

import { useLiveRefresh } from "../lib/live";
import { useConfirm } from "../components/ConfirmDialog";
/** Student voting: the list of elections and the ballot reached by link or QR code. */
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FaArrowLeft, FaCheckCircle, FaVoteYea } from "../lib/icons";
import { api, mediaUrl, studentApi } from "../lib/api";
import { getRole, getUser } from "../lib/session";
import { ElectionCard, ElectionResults, byPosition, closingText } from "../components/ElectionParts";
import { PageLoader } from "../components/Loaders";
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, useToast } from "../components/UI";

const state = (e) => (e.hasVoted ? { label: "You voted", variant: "success" } : e.open ? { label: "Open", variant: "pending" } : { label: "Closed", variant: "default" });

export function StudentElections() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => studentApi("/student/elections").then((x) => setItems(x.data)).catch((err) => { setError(err.message); setItems((current) => current || []); }), []);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(load);
  return (
    <div>
      <PageHeader eyebrow="VOTING" title="Elections" description="Each student can vote once in an election." />
      {!items ? <PageLoader label="Loading elections…" /> : items.length === 0 ? (
        <EmptyState icon={<FaVoteYea />} title={error || "No elections yet"} description="You will be notified when voting opens." />
      ) : (
        <div className="row row-cols-1 row-cols-md-2 row-cols-xxl-3 g-4">
          {items.map((e) => (
            <ElectionCard key={e.id} election={e} to={`/vote/${e.id}`} primary={e.open && !e.hasVoted}
              action={e.open && !e.hasVoted ? "Vote now" : "View election"}
              status={{ label: state(e).label, tone: e.hasVoted ? "done" : e.open ? "open" : "closed" }} />
          ))}
        </div>
      )}
    </div>
  );
}

export function VotePage() {
  const confirm = useConfirm();
  const { id } = useParams();
  const toast = useToast();
  const [election, setElection] = useState(null);
  const [missing, setMissing] = useState("");
  const [choices, setChoices] = useState({});
  const [busy, setBusy] = useState(false);
  const voter = getUser();
  const isAdmin = getRole() === "admin";

  const load = useCallback(() => api(`/student/elections/${id}`).then((x) => setElection(x.data)), [id]);
  useEffect(() => {
    load().catch((err) => setMissing(err.status === 404 ? "This election is not available yet." : err.message));
    // Keeps the page in step when voting is closed or results change.
    const timer = setInterval(() => load().catch(() => {}), 15000);
    return () => clearInterval(timer);
  }, [load]);
  // Reloads at the exact closing time.
  useEffect(() => {
    const wait = election?.open && election.closesAt ? new Date(election.closesAt) - Date.now() : 0;
    if (wait <= 0 || wait > 2 ** 31 - 1) return undefined;
    const timer = setTimeout(() => load().catch(() => {}), wait + 500);
    return () => clearTimeout(timer);
  }, [election?.open, election?.closesAt, load]);

  const submit = async (event) => {
    event.preventDefault();
    if (!(await confirm({ title: "Submit your vote?", message: "You can vote only once and cannot change it.", confirmLabel: "Submit vote", danger: false }))) return;
    setBusy(true);
    try {
      const x = await api(`/student/elections/${id}/vote`, { method: "POST", body: JSON.stringify({ choices: Object.values(choices) }) });
      setElection(x.data);
      toast.success("Your vote has been recorded");
    } catch (err) {
      toast.error(err.message);
      load().catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const canVote = election?.open && !election.hasVoted;
  return (
    <main className="vote-page">
      <div className="container">
        <Link to={isAdmin ? "/admin/elections" : "/dashboard/elections"} className="detail-back"><FaArrowLeft aria-hidden="true" /> All elections</Link>
        {missing ? <EmptyState icon={<FaVoteYea />} title={missing} /> : !election ? <PageLoader label="Loading ballot…" /> : (
          <>
            <PageHeader eyebrow={election.department} title={election.title} description={closingText(election)} />
            {election.description && <p>{election.description}</p>}
            <p className="text-muted">Signed in as <strong>{voter?.fullName || voter?.name}</strong> ({voter?.email}).</p>
            {election.hasVoted && <p className="vote-notice" role="status"><FaCheckCircle aria-hidden="true" /> You have voted in this election. Thank you.</p>}
            {!election.open && !election.hasVoted && <p className="vote-notice" role="status">Voting is closed. No more votes can be cast.</p>}
            {canVote && (
              <form onSubmit={submit}>
                {byPosition(election.candidates).map(([position, candidates], index) => (
                  <fieldset key={position} className="ballot">
                    <legend>{position || "Choose your candidate"}</legend>
                    <div className="ballot-grid">
                      {candidates.map((c) => (
                        <label key={c.id} className={`ballot-card ${choices[position] === c.id ? "is-chosen" : ""}`}>
                          <img src={mediaUrl(c.photo)} alt="" />
                          <span><strong>{c.name}</strong><small>{c.description}</small></span>
                          <input type="radio" name={`position-${index}`} required data-error={`Choose a candidate${position ? ` for ${position}` : ""}.`} checked={choices[position] === c.id} onChange={() => setChoices((v) => ({ ...v, [position]: c.id }))} />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <Button type="submit" size="lg" icon={<FaVoteYea />} loading={busy}>Submit my vote</Button>
              </form>
            )}
            {election.results ? (
              <Card className="mt-3">
                <CardHeader><h3>{election.open ? "Results so far" : "Final results"} ({election.totalVotes} {election.totalVotes === 1 ? "vote" : "votes"})</h3></CardHeader>
                <ElectionResults election={election} />
              </Card>
            ) : !canVote && (
              <p className="text-muted">{election.resultsShared ? "Results appear after voting closes." : "The executives are not showing results to voters."}</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}

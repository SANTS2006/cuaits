/**
 * Department elections. Executives manage them; signed-in students and executives vote once per email.
 * A ballot's choices are never returned next to the voter's identity by any route.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { store } from '../store.js';
import { auth, voterAuth } from '../lib/session.js';
import { handle, text, validate } from '../lib/validation.js';
import { appUrl } from '../lib/mailer.js';
import { receiveFile, removeFile, saveFile } from '../services/storage.js';
import { notify } from '../services/notifications.js';

const notFound = (res) => res.status(404).json({ message: 'Election not found.' });
const refuse = (res, message, status = 400) => res.status(status).json({ message });

/** Open only while an executive has it open AND the closing time (if any) has not passed. */
export const isOpen = (election, now = Date.now()) => election.status === 'open'
  && (!election.closesAt || now < new Date(election.closesAt).getTime());

export const voterKey = (electionId, email) => `${electionId}:${String(email).trim().toLowerCase()}`;

const votesFor = async (electionId) => (await store.all('votes')).filter((v) => v.electionId === electionId);

export function tally(election, votes) {
  return election.candidates.map((c) => ({ candidateId: c.id, votes: votes.filter((v) => Object.values(v.choices).includes(c.id)).length }));
}

const base = (election) => ({
  id: election._id, title: election.title, department: election.department, description: election.description || '',
  closesAt: election.closesAt || null, candidates: election.candidates, open: isOpen(election),
});

const adminView = (election, votes) => ({
  ...base(election), status: election.status, showResults: election.showResults, createdAt: election.createdAt,
  link: `${appUrl()}/vote/${election._id}`, totalVotes: votes.length, results: tally(election, votes),
});

/** Voters see results only if executives allow it, and only after voting or once voting has ended. */
const voterView = (election, votes, student) => {
  const keys = [student.email, ...(student.previousEmails || [])].map((email) => voterKey(election._id, email));
  const hasVoted = votes.some((v) => keys.includes(v.voterKey) || v.accountKey === `${election._id}:${student._id}`);
  const ended = !isOpen(election);
  const visible = election.showResults && (hasVoted || ended);
  return {
    ...base(election), hasVoted, resultsShared: election.showResults,
    ...(visible ? { results: tally(election, votes), totalVotes: votes.length } : {}),
  };
};

// Drafts (never opened) are hidden from students.
const published = (election) => Boolean(election.openedAt);

export const openElectionCount = async () => (await store.all('elections')).filter((e) => published(e) && isOpen(e)).length;
/** For a dashboard: how many elections are open, and how many this person has not voted in. */
export async function electionSummaryFor(account) {
  const open = (await store.all('elections')).filter((e) => published(e) && isOpen(e));
  const votes = open.length ? await store.all('votes') : [];
  const waiting = open.filter((e) => !voterView(e, votes.filter((v) => v.electionId === e._id), account).hasVoted).length;
  return { open: open.length, waiting };
}

const closing = z.union([z.literal(''), z.iso.datetime({ offset: true, error: 'Choose a valid closing date and time.' })]).optional();
const electionShape = z.object({
  title: text(160), department: text(120), description: z.string().trim().max(1000).optional(),
  closesAt: closing, showResults: z.boolean().optional(),
});
const candidateShape = z.object({
  name: text(100), position: z.string().trim().max(80).optional(), description: text(600),
});

export default function electionRoutes() {
  const router = Router();
  const withElection = handle(async (req, res, next) => {
    req.election = await store.get('elections', req.params.id);
    return req.election ? next() : notFound(res);
  });
  const reply = async (res, election, status = 200) => res.status(status).json({ data: adminView(election, await votesFor(election._id)) });

  /* ---------- Executives ---------- */
  router.get('/elections', auth, handle(async (req, res) => {
    const votes = await store.all('votes');
    const data = (await store.all('elections')).reverse().map((e) => adminView(e, votes.filter((v) => v.electionId === e._id)));
    res.json({ data });
  }));
  router.get('/elections/:id', auth, withElection, handle(async (req, res) => reply(res, req.election)));
  router.post('/elections', auth, validate(electionShape), handle(async (req, res) => {
    const election = await store.insert('elections', {
      ...req.body, closesAt: req.body.closesAt || '', showResults: Boolean(req.body.showResults),
      status: 'closed', openedAt: '', candidates: [], createdBy: req.admin._id,
    });
    await reply(res, election, 201);
  }));
  router.put('/elections/:id', auth, withElection, validate(electionShape.partial()), handle(async (req, res) => {
    const { closesAt } = req.body;
    if (closesAt && closesAt !== req.election.closesAt && new Date(closesAt) <= new Date()) return refuse(res, 'The closing time must be in the future.');
    await reply(res, await store.update('elections', req.election._id, req.body));
  }));
  router.post('/elections/:id/status', auth, withElection, validate(z.object({ status: z.enum(['open', 'closed']) })), handle(async (req, res) => {
    const { election } = req;
    const patch = { status: req.body.status };
    if (patch.status === 'open') {
      if (!election.candidates.length) return refuse(res, 'Add at least one candidate before opening the election.');
      if (election.closesAt && new Date(election.closesAt) <= new Date()) return refuse(res, 'The closing time has passed. Change or clear it first.');
      patch.openedAt = election.openedAt || new Date().toISOString();
    }
    const updated = await store.update('elections', election._id, patch);
    if (patch.status === 'open' && !election.openedAt) {
      await notify({ audience: 'admins', exclude: [req.admin._id], type: 'election', title: `Voting is open: ${updated.title}`, body: `${updated.department} election.`, href: `/vote/${updated._id}`, refId: updated._id });
      await notify({ audience: 'students', type: 'election', title: `Voting is open: ${updated.title}`, body: `${updated.department} election. You can vote once.`, href: `/vote/${updated._id}`, refId: updated._id });
    }
    await reply(res, updated);
  }));
  router.delete('/elections/:id', auth, withElection, handle(async (req, res) => {
    for (const vote of await votesFor(req.election._id)) await store.remove('votes', vote._id);
    await store.remove('elections', req.election._id);
    for (const c of req.election.candidates) await removeFile(c.photo).catch(() => {});
    res.status(204).end();
  }));

  /* ---------- Candidates: the ballot is fixed once the first vote is cast ---------- */
  const ballotEditable = handle(async (req, res, next) => ((await votesFor(req.election._id)).length
    ? refuse(res, 'Candidates cannot be changed after voting has started.', 409) : next()));
  const photoUpload = receiveFile('photo', { kinds: ['image'], maxMb: 5 });
  const saveCandidate = handle(async (req, res) => {
    const { election } = req;
    const existing = election.candidates.find((c) => c.id === req.params.candidateId);
    if (req.params.candidateId && !existing) return refuse(res, 'Candidate not found.', 404);
    if (!existing && election.candidates.length >= 60) return refuse(res, 'An election can have up to 60 candidates.');
    if (!existing && !req.file) return refuse(res, 'Upload a picture of the candidate.');
    const photo = req.file ? await saveFile('candidates', req.file.buffer, req.fileType) : existing.photo;
    const candidate = { id: existing?.id || randomUUID(), ...req.body, position: req.body.position || '', photo };
    const candidates = existing ? election.candidates.map((c) => (c.id === existing.id ? candidate : c)) : [...election.candidates, candidate];
    const updated = await store.update('elections', election._id, { candidates });
    if (req.file && existing) await removeFile(existing.photo).catch(() => {});
    return reply(res, updated, existing ? 200 : 201);
  });
  router.post('/elections/:id/candidates', auth, withElection, ballotEditable, photoUpload, validate(candidateShape), saveCandidate);
  router.put('/elections/:id/candidates/:candidateId', auth, withElection, ballotEditable, photoUpload, validate(candidateShape), saveCandidate);
  router.delete('/elections/:id/candidates/:candidateId', auth, withElection, ballotEditable, handle(async (req, res) => {
    const gone = req.election.candidates.find((c) => c.id === req.params.candidateId);
    if (!gone) return refuse(res, 'Candidate not found.', 404);
    const candidates = req.election.candidates.filter((c) => c.id !== gone.id);
    const updated = await store.update('elections', req.election._id, { candidates, ...(candidates.length ? {} : { status: 'closed' }) });
    await removeFile(gone.photo).catch(() => {});
    return reply(res, updated);
  }));

  /* ---------- Voters: students and executives ---------- */
  router.get('/student/elections', voterAuth, handle(async (req, res) => {
    const votes = await store.all('votes');
    const data = (await store.all('elections')).filter(published).reverse()
      .map((e) => voterView(e, votes.filter((v) => v.electionId === e._id), req.voter));
    res.json({ data });
  }));
  router.get('/student/elections/:id', voterAuth, withElection, handle(async (req, res) => (published(req.election)
    ? res.json({ data: voterView(req.election, await votesFor(req.election._id), req.voter) })
    : notFound(res))));

  // Limited per account, not per address: many students may share the campus network.
  const voteLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, keyGenerator: (req) => req.voter._id, standardHeaders: true, legacyHeaders: false, message: { message: 'Too many attempts. Try again shortly.' } });
  router.post('/student/elections/:id/vote', voterAuth, voteLimit, withElection, validate(z.object({
    choices: z.array(z.string().max(80)).min(1, 'Choose a candidate.').max(60),
  })), handle(async (req, res) => {
    // Read again right before saving, so a just-closed election cannot accept the vote.
    const election = await store.get('elections', req.election._id);
    if (!election || !published(election)) return notFound(res);
    if (!isOpen(election)) return refuse(res, 'Voting for this election is closed.', 403);
    const picked = election.candidates.filter((c) => req.body.choices.includes(c.id));
    const positions = new Set(election.candidates.map((c) => c.position));
    if (picked.length !== req.body.choices.length || picked.length !== positions.size || new Set(picked.map((c) => c.position)).size !== positions.size) {
      return refuse(res, 'Choose exactly one candidate for each position.');
    }
    const keys = [req.voter.email, ...(req.voter.previousEmails || [])].map((email) => voterKey(election._id, email));
    if ((await votesFor(election._id)).some((v) => keys.includes(v.voterKey))) return refuse(res, 'You have already voted in this election.', 409);
    try {
      // The database's unique index on voterKey is what guarantees one vote per email.
      await store.insert('votes', {
        voterKey: voterKey(election._id, req.voter.email), accountKey: `${election._id}:${req.voter._id}`, electionId: election._id,
        choices: Object.fromEntries(picked.map((c) => [c.position || 'Candidate', c.id])),
      });
    } catch (error) {
      if (error.status === 409) return refuse(res, 'You have already voted in this election.', 409);
      throw error;
    }
    return res.status(201).json({ data: voterView(election, await votesFor(election._id), req.voter) });
  }));

  return router;
}

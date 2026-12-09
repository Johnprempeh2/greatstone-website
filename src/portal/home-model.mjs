import { waitingForYou } from './portal-model.mjs';

// The home lists only actions confirmed by the two signed-in website feeds.
export function currentClientActions(docs = [], acceptances = [], email, snapshot) {
  const documentActions = waitingForYou(docs, { email, acceptances })
    .map((doc) => ({ id: `document:${doc.id}`, title: doc.title, detail: 'Read and respond to this document',
      href: `#portal/doc/${doc.id}` }));
  const requests = (snapshot?.documentRequests || []).filter((request) => request.status === 'open')
    .map((request) => ({ id: `request:${request.id}`, title: request.title,
      detail: 'Send the requested information', href: '#portal/deep-dive' }));
  return [...requests, ...documentActions];
}

const KIND_LABEL = { working: 'In progress', review: 'In review', done: 'Complete', cancelled: 'Closed' };

// The stage is GSAM's, as pushed in the v2 organisation snapshot: show its name, decide by its kind, and never
// work one out of documents, files or interview progress. A v1 snapshot carries no stage.
export function engagementStageView(snapshot) {
  const stage = snapshot?.engagementStage;
  if (!stage || !KIND_LABEL[stage.kind] || typeof stage.name !== 'string' || !stage.name.trim()) return null;
  const updated = Date.parse(stage.updatedAt);
  return { name: stage.name, kind: stage.kind, status: KIND_LABEL[stage.kind],
    updatedAt: Number.isNaN(updated) ? null : new Date(updated).toISOString() };
}

const INTERVIEW_CARD = {
  start: { title: 'Start your interview', detail: 'Your interview round is open.' },
  resume: { title: 'Continue your interview', detail: 'Pick up where you left off.' },
  done: { title: 'Your interview is complete', detail: 'Thank you. Your answers are with your project team.' },
};

// The interview engine's own state for this person (hub-card op): a card only for an open round. Every state links
// to the engine's home, which claims, resumes or shows the sign-off; the hub never routes past it.
export function interviewCardView(card) {
  const view = INTERVIEW_CARD[card?.state];
  return view ? { state: card.state, ...view, href: '#portal/interview' } : null;
}

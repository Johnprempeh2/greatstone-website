import test from 'node:test';
import assert from 'node:assert/strict';
import { currentClientActions, engagementStageView, interviewCardView } from './home-model.mjs';

test('home actions include only open requests and documents this person can act on', () => {
  const docs = [
    { id: 'a', title: 'Read me', action: 'accept', signatory_email: 'member@example.test' },
    { id: 'b', title: 'Other signer', action: 'accept', signatory_email: 'other@example.test' },
    { id: 'c', title: 'Already accepted', action: 'accept' },
  ];
  const snapshot = { documentRequests: [
    { id: 'd', title: 'Send evidence', status: 'open' },
    { id: 'e', title: 'Received evidence', status: 'received' },
  ] };
  assert.deepEqual(currentClientActions(docs, [{ document_id: 'c' }], 'MEMBER@example.test', snapshot), [
    { id: 'request:d', title: 'Send evidence', detail: 'Send the requested information', href: '#portal/deep-dive' },
    { id: 'document:a', title: 'Read me', detail: 'Read and respond to this document', href: '#portal/doc/a' },
  ]);
});

test('the stage shows the GSAM name and status from its kind, and nothing without a published stage', () => {
  const stage = { stageId: 's1', key: 'deep-dive', name: 'Deep dive', kind: 'review', updatedAt: '2026-10-24T09:00:00Z' };
  assert.deepEqual(engagementStageView({ engagementStage: stage }),
    { name: 'Deep dive', kind: 'review', status: 'In review', updatedAt: '2026-10-24T09:00:00.000Z' });
  assert.equal(engagementStageView({ engagementStage: { ...stage, key: 'done' } }).status, 'In review', 'key is never used');
  assert.equal(engagementStageView({ engagementStage: null, engagementStageMissing: 'no_case' }), null);
  assert.equal(engagementStageView({ engagementStage: { ...stage, kind: 'paused' } }), null);
  assert.equal(engagementStageView({ schema: 'gs-deep-dive-sync-v1', documentRequests: [{ status: 'received' }] }), null,
    'a v1 snapshot has no stage, and none is inferred from its documents');
  assert.equal(engagementStageView(null), null);
});

test('the interview card follows the engine state and is absent without an open round', () => {
  assert.deepEqual(interviewCardView({ state: 'start' }), { state: 'start', title: 'Start your interview',
    detail: 'Your interview round is open.', href: '#portal/interview' });
  assert.equal(interviewCardView({ state: 'resume' }).title, 'Continue your interview');
  assert.equal(interviewCardView({ state: 'done' }).href, '#portal/interview');
  for (const card of [{ state: null }, null, undefined, { state: 'declined' }]) assert.equal(interviewCardView(card), null);
});

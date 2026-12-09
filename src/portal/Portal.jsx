// Client portal (#portal, #portal/doc/<id>, #portal/receipt/<id>). GRE-1256; spec GRE-1227 revision 2, sections 2
// and 7. Under the existing customer sign-in. Every read is scoped by RLS (0037) to the signed-in person's company
// and to published documents; the explicit filters below are belt and braces. Acting goes through portal_accept()
// only: the company comes from the account and the email from the token, never from this page.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { portalStore } from './portal-store-api.mjs';
import { isCustomer, signOut, checkSession, onAuth } from '../store/customerAuth.mjs';
import { customerStore } from '../store/customer-store-api.mjs';
import { loadPortalAccount, nextPortalAccount } from './portal-account.mjs';
import { AuthGate } from '../store/AccountDashboard.jsx';
import DocumentView, { PrivacyNote } from './DocumentView.jsx';
import ActionPanel from './ActionPanel.jsx';
import { downloadPortalPdf } from './portal-file.mjs';
import DeepDiveClient from './DeepDiveClient.jsx';
import InterviewAgreement from './InterviewAgreement.jsx';
import PortalHeader from './PortalHeader.jsx';
import { currentClientActions, engagementStageView, interviewCardView } from './home-model.mjs';
import { portalOp } from './interview/api.mjs';
import {
  KIND_LABEL, docState, panelState, acceptanceFor, signatoryLabel,
} from './portal-model.mjs';
import { receiptRecord, emailStateLabel } from '../../netlify/functions/lib/shared/portal-receipt.mjs';
import '../store/store.css';
import '../store/admin.css';
import './portal.css';

const accountDeps = { checkSession, loadProfile: () => customerStore('profile') };

export default function Portal({ route }) {
  // undefined while checking; then { session: null }, { session, profile } or { error } (GRE-7592)
  const [account, setAccount] = useState(undefined);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const load = () => loadPortalAccount(accountDeps).then((next) => { if (active) setAccount((prev) => nextPortalAccount(prev, next)); });
    load();
    const { data } = onAuth(load);
    return () => { active = false; data?.subscription?.unsubscribe?.(); };
  }, [attempt]);

  if (account === undefined) return <div className="ca-wrap pt-wrap"><div className="ca-center pt-hold">Checking…</div></div>;
  if (account.error) return <div className="ca-wrap pt-wrap"><LoadFailed onRetry={() => { setAccount(undefined); setAttempt((n) => n + 1); }} /></div>;
  const { session, profile } = account;
  if (!session) return <AuthGate />;
  if (!isCustomer(profile)) return (
    <div className="ca-wrap pt-wrap"><div className="ca-center">
      <h1 className="pt-h1">This is not a client account</h1>
      <p>{session.user?.email} is not linked to a client company, so there is nothing to show here. Staff preview client documents in Clients &amp; DX → Portal.</p>
      <p><a href="#account">Your account and orders →</a></p>
      <button className="gs-btn ghost" onClick={() => signOut()}>Sign out</button>
    </div></div>
  );
  if (route.view === 'deep-dive') return <DeepDiveClient company={profile.customer} />;
  if (route.view === 'agreement') return <InterviewAgreement company={profile.customer} />;
  return <PortalData route={route} profile={profile} email={session.user?.email || profile.email} />;
}

function PortalData({ route, profile, email }) {
  const company = profile.customer;
  const [docs, setDocs] = useState(null);
  const [acceptances, setAcceptances] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [members, setMembers] = useState([]);
  const [err, setErr] = useState(null);
  const [deepDive, setDeepDive] = useState(undefined);
  const [deepDiveError, setDeepDiveError] = useState(false);
  const [interview, setInterview] = useState(null);

  const load = useCallback(async () => {
    setErr(null);
    const { data, error } = await portalStore('overview');
    if (error) { setErr(error); setDocs(null); setAcceptances(null); return; }
    setDocs(data.documents); setAcceptances(data.acceptances); setJobs(data.jobs); setMembers(data.members);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (route.view !== 'home') return;
    let active = true;
    const loadDeepDive = async () => {
      try {
        const response = await fetch('/api/deep-dive-client', { method: 'POST',
          headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'overview' }) });
        if (!response.ok) throw new Error('Deep Dive unavailable');
        const body = await response.json();
        if (active) { setDeepDive(body.data ?? null); setDeepDiveError(false); }
      } catch { if (active) { setDeepDive(null); setDeepDiveError(true); } }
    };
    loadDeepDive();
    // the interview engine's own answer for this account; off, signed out or failing means no card
    portalOp('hub-card').then(({ data }) => { if (active) setInterview(interviewCardView(data)); });
    return () => { active = false; };
  }, [route.view]);

  const loading = docs === null || acceptances === null;
  if (err && loading) return <Shell company={company}><LoadFailed onRetry={load} /></Shell>;
  if (route.view === 'receipt') return <Shell company={company} crumb><Receipt id={route.id} acceptances={acceptances} jobs={jobs} /></Shell>;
  if (route.view === 'doc') {
    return (
      <Shell company={company} crumb>
        {loading ? <Hold /> : <Reader id={route.id} docs={docs} acceptances={acceptances} jobs={jobs} members={members}
          company={company} email={email} profile={profile} onAccepted={load} />}
      </Shell>
    );
  }
  if (route.view === 'notfound') return <Shell company={company} crumb><NotFound /></Shell>;
  return <Shell company={company}>{loading ? <Hold /> : <Home docs={docs} acceptances={acceptances}
    email={email} err={err} onRetry={load} deepDive={deepDive} deepDiveError={deepDiveError}
    interview={interview} />}</Shell>;
}

function Shell({ company, crumb = false, children }) {
  return (
    <div className="ca-wrap pt-wrap" role="region" aria-label="Client portal">
      <PortalHeader company={company} current={crumb ? null : 'home'} />
      {crumb && <p className="pt-crumb"><a className="pt-back" href="#portal">← Your portal</a></p>}
      {children}
    </div>
  );
}

const Hold = () => <div className="pt-hold" aria-busy="true"><span className="gs-sr-only">Loading…</span></div>;

function LoadFailed({ onRetry }) {
  return (
    <div className="pt-empty" role="alert">
      <h1 className="pt-h1">We could not load your portal</h1>
      <p>Check your connection and try again. If it keeps happening, email <a href="mailto:dx@greatstonesoftware.co.uk">dx@greatstonesoftware.co.uk</a>.</p>
      <button className="gs-btn primary sm" onClick={onRetry}>Try again</button>
    </div>
  );
}

function NotFound() {
  return (
    <div className="pt-empty">
      <h1 className="pt-h1">This page is not in your portal</h1>
      <p>It may have been replaced by a newer version, or the link is not complete. <a href="#portal">Go to your portal</a>.</p>
    </div>
  );
}

function EngagementStage({ deepDive, deepDiveError }) {
  if (deepDive === undefined) return <p className="pt-muted" aria-busy="true">Checking your engagement stage…</p>;
  if (deepDiveError) return <p className="pt-muted">Your engagement stage could not load. Try again later.</p>;
  const stage = engagementStageView(deepDive);
  if (!stage) return <p className="pt-muted">Your project team has not published a stage here yet.</p>;
  return (
    <p className="pt-stage">
      <span className="pt-stage-name">{stage.name}</span>
      <span className={`pt-stage-kind is-${stage.kind}`}>{stage.status}</span>
      {stage.updatedAt && <span className="pt-muted pt-stage-when">Since <time dateTime={stage.updatedAt}>
        {new Date(stage.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</time></span>}
    </p>
  );
}

function Home({ docs, acceptances, email, err, onRetry, deepDive, deepDiveError, interview }) {
  const actions = currentClientActions(docs, acceptances, email, deepDive);
  return (
    <>
      <h1 className="pt-h1 pt-home-h" tabIndex={-1}>Your portal</h1>
      {err && <p className="pt-fail" role="alert">Some of your portal did not load. <button className="ca-link" onClick={onRetry}>Try again</button></p>}
      <section className="pt-card" aria-labelledby="pt-where">
        <h2 id="pt-where" className="pt-h2">Engagement stage</h2>
        <EngagementStage deepDive={deepDive} deepDiveError={deepDiveError} />
      </section>

      {interview && (
        <section className="pt-card" aria-labelledby="pt-interview">
          <h2 id="pt-interview" className="pt-h2">Interview</h2>
          <ul className="pt-list">
            <li>
              <a href={interview.href} className="pt-item">
                <span className="pt-item-t">{interview.title}</span>
                <span className="pt-item-m">{interview.detail}</span>
              </a>
            </li>
          </ul>
        </section>
      )}

      <section className="pt-card" aria-labelledby="pt-waiting">
        <h2 id="pt-waiting" className="pt-h2">Your actions</h2>
        {deepDive === undefined && <p className="pt-muted" aria-busy="true">Checking current actions…</p>}
        {deepDiveError && <p role="alert">Deep Dive actions could not load. Open <a href="#portal/deep-dive">Deep Dive</a> to check requests.</p>}
        {actions.length === 0 && deepDive !== undefined && !deepDiveError ? <p className="pt-muted">Nothing needs your action right now.</p> : actions.length > 0 && (
          <ul className="pt-list">
            {actions.map((action) => (
              <li key={action.id}>
                <a href={action.href} className="pt-item">
                  <span className="pt-item-t">{action.title}</span>
                  <span className="pt-item-m">{action.detail}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pt-card" aria-labelledby="pt-docs">
        <h2 id="pt-docs" className="pt-h2">Your documents</h2>
        {docs.length === 0 ? <p className="pt-muted">No documents yet. When we share one with you, it appears here.</p> : (
          <ul className="pt-list">
            {docs.map((d) => {
              const st = docState(d, acceptances);
              return (
                <li key={d.id}>
                  <a href={'#portal/doc/' + d.id} className="pt-item">
                    <span className="pt-item-t">{d.title}</span>
                    <span className="pt-item-m">{KIND_LABEL[d.kind]} · version {d.version}</span>
                    <span className={'pt-badge is-' + st.key}>{st.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function Reader({ id, docs, acceptances, jobs, members, company, email, profile, onAccepted }) {
  const doc = docs.find((d) => d.id === id);
  useEffect(() => { const h = document.getElementById('pt-doc-title'); if (h) h.focus({ preventScroll: true }); }, [id]);
  if (!doc) return <NotFound />;
  const state = panelState(doc, { email, acceptances });
  const acc = acceptanceFor(doc, acceptances);
  const submit = async ({ name, title, confirmed }) => {
    const { data, error } = await portalStore('accept', { documentId: doc.id, name, title, confirmed });
    if (error) throw error;
    onAccepted();
    return { acceptance: data, job: null };
  };
  const loadJob = async (accId) => {
    const { data } = await portalStore('job', { acceptanceId: accId });
    return data;
  };
  return (
    <DocumentView doc={doc} onDownloadPdf={() => downloadPortalPdf(doc.id)}>
      <ActionPanel doc={doc} company={company.name} email={email} defaultName={profile.full_name || ''}
        state={state} acceptance={acc} job={acc ? jobs.find((j) => j.acceptance_id === acc.id) : null}
        signatoryName={signatoryLabel(doc, members)} onSubmit={submit} loadJob={loadJob} />
    </DocumentView>
  );
}

export function ReceiptView({ acceptance, document, job, linkToVersion = true }) {
  const r = receiptRecord(acceptance, document);
  const live = document && document.status === 'published';
  return (
    <article className="pt-receipt" aria-labelledby="pt-receipt-h">
      <header>
        <span className="st-kicker">Receipt</span>
        <h1 id="pt-receipt-h" className="pt-h1" tabIndex={-1}>{r.action}: {document ? document.title : 'Document'}</h1>
      </header>
      <dl className="pt-rec">{r.record.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={k.startsWith('Fingerprint') ? 'pt-sha-full' : undefined}>{v}</dd></div>)}</dl>
      <h2 className="pt-h2">Wording confirmed</h2>
      <blockquote className="pt-quote">{r.confirmation}</blockquote>
      <div className="pt-rec-blocks">
        <section aria-labelledby="pt-ver"><h2 id="pt-ver" className="pt-h2">Verified from the account</h2>
          <dl className="pt-rec">{r.verified.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
        <section aria-labelledby="pt-ent"><h2 id="pt-ent" className="pt-h2">Entered by the signer</h2>
          <dl className="pt-rec">{r.entered.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
      </div>
      <p className="pt-email-state" role="status">{emailStateLabel(job)}</p>
      <div className="pt-actions pt-noprint">
        <button className="gs-btn ghost sm" onClick={() => window.print()}>Print this receipt</button>
        {linkToVersion && document && (live
          ? <a className="gs-btn ghost sm" href={'#portal/doc/' + document.document_id}>Open the accepted version</a>
          : <span className="pt-muted pt-small">This version is no longer shown in the portal ({document.status}). The email copy has the full text.</span>)}
      </div>
      <PrivacyNote />
    </article>
  );
}

function Receipt({ id, acceptances, jobs }) {
  const [doc, setDoc] = useState(undefined);
  const acc = useMemo(() => (acceptances || []).find((a) => a.id === id), [acceptances, id]);
  useEffect(() => {
    portalStore('receipt-document', { acceptanceId: id }).then(({ data }) => setDoc(data || null));
  }, [id]);
  useEffect(() => { if (acc && doc !== undefined) { const h = document.getElementById('pt-receipt-h'); if (h) h.focus({ preventScroll: true }); } }, [acc, doc]);
  if (acceptances === null || doc === undefined) return <Hold />;
  if (!acc) return <NotFound />;
  return <ReceiptView acceptance={acc} document={doc} job={jobs.find((j) => j.acceptance_id === acc.id)} />;
}

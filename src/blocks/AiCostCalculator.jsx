import { useState, useId, useEffect, useMemo, useCallback, useRef } from 'react';
import { useReveal } from './reveal.js';
import { Arrow } from './icons.jsx';
import { resolveLink } from '../lib/link-resolver.mjs';
import { track, getConsent, getAttribution } from '../lib/analytics.js';
import { fireLead, validateEnquiry } from '../lib/enquiry.mjs';
import { sendToolLead } from '../lib/lead-tools.mjs';
import { Turnstile, TURNSTILE_KEY } from './Turnstile.jsx';
import { LEAD_TOOL_COPY } from '../data/ai-lead-tools-copy.mjs';

const COPY = LEAD_TOOL_COPY.calculator;

// The AI Cost Calculator lead magnet (Ben + John, 1 Jul marketing session — "how much money am I leaving
// on the table"). Three honest inputs show what the manual work costs each year (the hook, live and
// ungated); to see how much AI could recover and take an estimate away, the visitor gives name/company/email
// (the value exchange). Pure frontend: the arithmetic and the CSV are built client-side, the only side
// effect is a generate_lead analytics event (dormant until GTM is set). No backend. Dovetails with the
// AI Baseline Survey.

const clampNum = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const fmtInt = (n) => Math.round(n).toLocaleString('en-GB');

// Module scope so its identity is stable across renders. A slider (John, 30 Nov): the current value shows beside
// the label and is read out with its unit; arrow keys, Page Up/Down, Home and End work natively.
function Field({ id, label, value, set, suffix, min, max, step = 1, disabled }) {
  const v = clampNum(value, min, max);
  const shown = `${suffix?.before || ''}${fmtInt(v)}${suffix?.after ? ' ' + suffix.after : ''}`;
  return (
    <div className="b-acc-field">
      <label className="b-acc-flabel" htmlFor={id}>{label}</label>
      <output className="b-acc-fval" htmlFor={id} aria-hidden="true">{shown}</output>
      <input id={id} className="b-acc-range" type="range" min={min} max={max} step={step} disabled={disabled}
        value={v} aria-valuetext={shown} onChange={(e) => set(Number(e.target.value))}
        style={{ '--p': `${((v - min) / (max - min)) * 100}%` }} />
    </div>
  );
}

export function AiCostCalculator({
  puck, anchorId = '', kicker, heading, intro, teamLabel, hoursLabel, costLabel,
  defaultTeam = 12, defaultHours = 6, defaultCost = 32, weeksPerYear = 46, currency = '£',
  recoveryPct = 55, onTheTableLead, savingsLead, gateHeading, gateBody, nameLabel, companyLabel, emailLabel,
  dataNotice, submitLabel, sentNote, failNote, csvFooter, ctaLabel, ctaHref, footnote, formFields,
  requestLabel, requestHref,
}) {
  const ref = useReveal();
  const uid = useId();
  const [team, setTeam] = useState(defaultTeam);
  const [hours, setHours] = useState(defaultHours);
  const [cost, setCost] = useState(defaultCost);
  const [lead, setLead] = useState({ name: '', company: '', email: '' });
  const [unlocked, setUnlocked] = useState(false);
  const [err, setErr] = useState('');
  const [sendState, setSendState] = useState('idle');
  const [token, setToken] = useState(null);
  const [website, setWebsite] = useState('');
  const resultStatusRef = useRef(null);
  useEffect(() => { if (unlocked) resultStatusRef.current?.focus(); }, [unlocked]);
  // keep live inputs in step with editable defaults in the Puck editor (no remount there); no-op for visitors
  useEffect(() => { setTeam(defaultTeam); setHours(defaultHours); setCost(defaultCost); }, [defaultTeam, defaultHours, defaultCost]);

  const { hoursYr, costYr, saving, pct } = useMemo(() => {
    const t = clampNum(team, 1, 100000), h = clampNum(hours, 0, 80), c = clampNum(cost, 0, 100000);
    const w = clampNum(weeksPerYear, 1, 52), p = clampNum(recoveryPct, 0, 90);
    const hy = t * h * w;
    const cy = hy * c;
    return { hoursYr: hy, costYr: cy, saving: cy * (p / 100), pct: p };
  }, [team, hours, cost, weeksPerYear, recoveryPct]);

  const submitGate = async (e) => {
    e.preventDefault();
    if (!e.currentTarget.reportValidity()) return;
    const name = lead.name.trim(), company = lead.company.trim(), email = lead.email.trim();
    const errors = validateEnquiry({ name, email });
    if (Object.keys(errors).length) { setErr(Object.values(errors).join(' ')); return; }
    if (TURNSTILE_KEY && !token) { setErr(LEAD_TOOL_COPY.securityError); return; }
    setErr('');
    setSendState('sending');
    const attribution = getAttribution();
    const out = await sendToolLead({ name, company, email, interest: 'AI Cost Calculator',
      summary: `Team ${clampNum(team, 1, 100000)}, ${clampNum(hours, 0, 80)} hrs/person/week, ${currency}${clampNum(cost, 0, 100000)}/hr. Cost a year: ${currency}${fmtInt(costYr)}. AI could recover about: ${currency}${fmtInt(saving)}.`,
      attribution, page: window.location.pathname + window.location.hash, website, turnstile: token });
    setSendState(out.ok ? 'sent' : 'failed');
    if (out.ok) fireLead({ track, getConsent, attribution, form: 'ai_cost_calc' });
    setUnlocked(true);
  };

  const downloadEstimate = useCallback(() => {
    const cell = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const rows = [
      [COPY.title],
      [COPY.name, lead.name], [COPY.company, lead.company],
      [],
      [COPY.peopleAffected, clampNum(team, 1, 100000)],
      [COPY.hoursPerPerson, clampNum(hours, 0, 80)],
      [COPY.hourlyCost, currency + fmtInt(clampNum(cost, 0, 100000))],
      [COPY.workingWeeks, clampNum(weeksPerYear, 1, 52)],
      [],
      [COPY.annualHours, fmtInt(hoursYr)],
      [COPY.annualCost, currency + fmtInt(costYr)],
      [COPY.recoveryRate, pct + '%'],
      [COPY.annualSaving, currency + fmtInt(saving)],
      [],
      [csvFooter],
    ];
    try {
      const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'greatstone-ai-cost-estimate.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e) { /* download unsupported — the on-screen figures still stand */ }
  }, [lead, team, hours, cost, weeksPerYear, recoveryPct, currency, csvFooter, costYr, saving, hoursYr, pct]);

  return (
    <section ref={ref} id={anchorId || undefined} className="b-acc band-light gs-rhythm" tabIndex={anchorId ? -1 : undefined}>
      <div className="wrap b-acc-wrap">
        <div className="b-acc-head" data-reveal>
          {kicker ? <span className="kicker">{kicker}</span> : null}
          {heading ? <h2 className="h2 b-acc-h">{heading}</h2> : null}
          {intro ? <p className="b-acc-intro muted">{intro}</p> : null}
        </div>
        <div className="b-acc-grid" data-reveal>
          <div className="b-acc-inputs">
            <Field id={uid + 't'} label={teamLabel} value={team} set={setTeam} min={1} max={250} disabled={unlocked || sendState === 'sending'} suffix={{ after: COPY.people }} />
            <Field id={uid + 'h'} label={hoursLabel} value={hours} set={setHours} min={0} max={40} disabled={unlocked || sendState === 'sending'} suffix={{ after: COPY.hoursSuffix }} />
            <Field id={uid + 'c'} label={costLabel} value={cost} set={setCost} min={10} max={150} disabled={unlocked || sendState === 'sending'} suffix={{ before: currency, after: COPY.costSuffix }} />
          </div>

          <div className="b-acc-result">
            {/* the hook — live + ungated: what the manual work costs each year */}
            <div className="b-acc-rlead" aria-hidden="true">{onTheTableLead}</div>
            <div className="b-acc-rbig" aria-hidden="true"><b>{currency}{fmtInt(costYr)}</b> <span>{COPY.onTable}</span></div>
            <p className="gs-sr-only" role="status" aria-live="polite">{onTheTableLead} {currency}{fmtInt(costYr)} {COPY.year}, about {fmtInt(hoursYr)} {COPY.manualWork}</p>

            {requestLabel && !unlocked ? (
              // John, 30 Nov: the calculator hands over to the section after it, which asks for the email.
              <div className="b-acc-actions"><a className="b-cta b-acc-cta b-acc-request" {...resolveLink(requestHref)}>{requestLabel}<Arrow /></a></div>
            ) : unlocked ? (
              <div className="b-acc-reveal">
                <p className="b-acc-send-state" role="status" ref={resultStatusRef} tabIndex={-1}>{sendState === 'sent' ? sentNote : failNote.replace('{contact}', LEAD_TOOL_COPY.contactEmail)}</p>
                <div className="b-acc-saving">
                  <span className="b-acc-slead">{savingsLead}</span>
                  <span className="b-acc-sbig">{currency}{fmtInt(saving)}<span> {COPY.year}</span></span>
                  <span className="b-acc-snote">{COPY.savingNote(pct)}</span>
                </div>
                <div className="b-acc-actions">
                  {ctaLabel ? <a className="b-cta b-acc-cta" {...resolveLink(ctaHref)}>{ctaLabel}<Arrow /></a> : null}
                  <button type="button" className="b-acc-dl" onClick={downloadEstimate}>{COPY.download}</button>
                </div>
              </div>
            ) : (
              <form className="b-acc-gate" onSubmit={submitGate} noValidate>
                <p className="b-acc-gate-h">{gateHeading}</p>
                <p className="b-acc-gate-b muted">{gateBody}</p>
                <div className="b-acc-gfield"><label htmlFor={uid + 'n'}>{nameLabel}</label><input id={uid + 'n'} value={lead.name} onChange={(e) => setLead((l) => ({ ...l, name: e.target.value }))} autoComplete="name" placeholder={formFields?.name?.placeholder} required /></div>
                {(!formFields || formFields.company) ? <div className="b-acc-gfield"><label htmlFor={uid + 'co'}>{companyLabel}</label><input id={uid + 'co'} value={lead.company} onChange={(e) => setLead((l) => ({ ...l, company: e.target.value }))} autoComplete="organization" placeholder={formFields?.company?.placeholder} required={!!formFields?.company?.required} /></div> : null}
                <div className="b-acc-gfield"><label htmlFor={uid + 'e'}>{emailLabel}</label><input id={uid + 'e'} type="email" value={lead.email} onChange={(e) => setLead((l) => ({ ...l, email: e.target.value }))} autoComplete="email" placeholder={formFields?.email?.placeholder} required /></div>
                <div className="gs-sr-only" aria-hidden="true"><label htmlFor={uid + 'w'}>{LEAD_TOOL_COPY.honeypot}</label><input id={uid + 'w'} tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></div>
                <Turnstile onToken={setToken} />
                {err ? <div className="b-acc-err" role="alert">{err}</div> : null}
                <p className="b-acc-notice">{dataNotice} <a href={puck?.publicSite ? '/privacy' : '#go/privacy'}>{LEAD_TOOL_COPY.privacyPolicy}</a>.</p>
                <button type="submit" className="b-cta b-acc-unlock" disabled={sendState === 'sending'}>{sendState === 'sending' ? LEAD_TOOL_COPY.sending : submitLabel}<Arrow /></button>
              </form>
            )}
          </div>
        </div>
        {footnote ? <p className="b-acc-foot" data-reveal>{footnote}</p> : null}
      </div>
    </section>
  );
}

export const css = `
.b-acc{padding:clamp(56px,9vw,110px) 0;position:relative;scroll-margin-top:96px}
.b-acc-wrap{max-width:960px}
.b-acc-head{margin-bottom:clamp(22px,4vw,40px);max-width:640px}
.b-acc-h{font-size:clamp(1.5rem,3.4vw,2.4rem);font-weight:800;letter-spacing:-.02em;line-height:1.06;margin-top:.5rem}
.b-acc-intro{margin-top:.7rem;color:var(--gs-text-muted);line-height:1.7}
.b-acc-grid{display:grid;grid-template-columns:1fr 1fr;gap:clamp(20px,3.4vw,44px);align-items:stretch}
@media(max-width:760px){.b-acc-grid{grid-template-columns:1fr}}
.b-acc-inputs{display:flex;flex-direction:column;gap:18px;justify-content:center}
.b-acc-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:baseline;gap:4px 12px}
.b-acc-field .b-acc-range{grid-column:1/-1}
.b-acc-flabel{font-size:.78rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--gs-text-muted)}
.b-acc-fwrap{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.03);border:1px solid var(--gs-border-soft);border-radius:12px;padding:4px 14px;transition:border-color .2s var(--gs-ease,ease)}
.b-acc-fwrap:focus-within{border-color:var(--gs-accent-mid,rgba(200,255,0,.4));box-shadow:0 0 0 3px var(--gs-accent-dim,rgba(200,255,0,.12))}
.b-acc-fval{font-size:1.3rem;font-weight:800;color:var(--gs-text);font-variant-numeric:tabular-nums}
.b-acc-range{-webkit-appearance:none;appearance:none;width:100%;height:44px;margin:0;background:transparent;cursor:pointer;touch-action:pan-y}
.b-acc-range::-webkit-slider-runnable-track{height:6px;border-radius:3px;background:linear-gradient(90deg,var(--gs-accent) var(--p,50%),var(--gs-border-soft,rgba(255,255,255,.14)) var(--p,50%))}
.b-acc-range::-moz-range-track{height:6px;border-radius:3px;background:var(--gs-border-soft,rgba(255,255,255,.14))}
.b-acc-range::-moz-range-progress{height:6px;border-radius:3px;background:var(--gs-accent)}
.b-acc-range::-webkit-slider-thumb{-webkit-appearance:none;width:28px;height:28px;margin-top:-11px;border-radius:50%;background:var(--gs-accent);border:3px solid #0e1611;box-shadow:0 0 0 1px var(--gs-accent)}
.b-acc-range::-moz-range-thumb{width:28px;height:28px;border-radius:50%;background:var(--gs-accent);border:3px solid #0e1611}
.b-acc-range:focus-visible{outline:none}
.b-acc-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 4px var(--gs-accent-mid,rgba(200,255,0,.4))}
.b-acc-range:focus-visible::-moz-range-thumb{box-shadow:0 0 0 4px var(--gs-accent-mid,rgba(200,255,0,.4))}
.b-acc-range:disabled{opacity:.55;cursor:default}
.b-acc-request{width:100%;justify-content:center;text-align:center;white-space:normal;line-height:1.3;min-height:48px}
@media(max-width:600px){.b-acc-range::-webkit-slider-thumb{width:32px;height:32px;margin-top:-13px}.b-acc-range::-moz-range-thumb{width:32px;height:32px}}
.b-acc-input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--gs-text);font-family:'Montserrat',sans-serif;font-size:1.3rem;font-weight:800;padding:12px 0;font-variant-numeric:tabular-nums}
.b-acc-input::-webkit-outer-spin-button,.b-acc-input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.b-acc-input[type=number]{-moz-appearance:textfield}
.b-acc-affix{flex:none;font-size:.84rem;font-weight:600;color:var(--gs-text-faint);white-space:nowrap}
.b-acc-result{display:flex;flex-direction:column;justify-content:center;gap:8px;padding:clamp(24px,3vw,36px);border-radius:16px;
  background:linear-gradient(180deg,rgba(200,255,0,.07),rgba(255,255,255,.015));border:1px solid var(--gs-border);box-shadow:0 24px 70px -38px rgba(200,255,0,.22)}
.b-acc-rlead{font-size:.78rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--gs-text-faint)}
.b-acc-rbig{line-height:1}
.b-acc-rbig b{font-size:clamp(2.2rem,6vw,3.4rem);font-weight:900;letter-spacing:-.03em;color:var(--gs-text);font-variant-numeric:tabular-nums}
.b-acc-rbig span{display:block;margin-top:6px;font-size:.9rem;font-weight:700;color:var(--gs-text-muted)}
/* gate */
.b-acc-gate{margin-top:18px;border-top:1px solid var(--gs-border-soft);padding-top:18px;display:flex;flex-direction:column;gap:10px}
.b-acc-gate-h{font-weight:800;font-size:1rem}
.b-acc-gate-b{font-size:.86rem;margin-top:-4px}
.b-acc-gfield{display:flex;flex-direction:column;gap:5px}
.b-acc-gfield label{font-size:.72rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--gs-text-muted)}
.b-acc-gfield input{width:100%;font-family:inherit;font-size:.95rem;color:var(--gs-text);background:rgba(255,255,255,.03);border:1px solid var(--gs-border-soft);border-radius:9px;padding:.65em .8em;transition:border-color .2s var(--gs-ease,ease),box-shadow .2s var(--gs-ease,ease)}
.b-acc-gfield input:focus{outline:none;border-color:var(--gs-accent-mid,rgba(200,255,0,.4));box-shadow:0 0 0 3px var(--gs-accent-dim,rgba(200,255,0,.12))}
.b-acc-err{background:rgba(255,107,107,.12);border:1px solid rgba(255,107,107,.4);color:#ffb3b3;padding:.6em .9em;border-radius:9px;font-size:.82rem}
.b-acc-notice,.b-acc-send-state{font-size:.82rem;line-height:1.6;color:var(--gs-text-muted)}
.b-acc-notice a{color:var(--gs-text);text-underline-offset:3px}
.b-acc-unlock{margin-top:4px;width:100%;justify-content:center}
/* reveal */
.b-acc-saving{display:flex;flex-direction:column;gap:4px;margin-top:16px;padding-top:16px;border-top:1px solid var(--gs-border-soft)}
.b-acc-slead{font-size:.78rem;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--gs-accent)}
.b-acc-sbig{font-size:clamp(2.4rem,7vw,3.8rem);font-weight:900;letter-spacing:-.03em;color:var(--gs-accent);font-variant-numeric:tabular-nums;line-height:1}
.b-acc-sbig span{font-size:.9rem;font-weight:700;color:var(--gs-text);margin-left:6px}
.b-acc-snote{font-size:.82rem;color:var(--gs-text-muted)}
.b-acc-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px}
.b-acc-dl{background:none;border:1px solid var(--gs-border-strong,rgba(200,255,0,.18));color:var(--gs-text);font:inherit;font-size:.88rem;font-weight:700;cursor:pointer;border-radius:100px;padding:.65em 1.1em;transition:border-color .2s var(--gs-ease,ease)}
.b-acc-dl:hover{border-color:var(--gs-accent)}
.b-acc-foot{margin-top:18px;font-size:.8rem;color:var(--gs-text-faint);max-width:70ch;line-height:1.6}
.b-acc.band-light .b-acc-h{font-size:clamp(2rem,4vw,2.75rem);letter-spacing:-.025em;line-height:1.08}
.b-acc.band-light .b-acc-fwrap,.b-acc.band-light .b-acc-gfield input{background:var(--gs-card);border-color:var(--gs-border-soft)}
.b-acc.band-light .b-acc-fwrap:focus-within{border-color:var(--gs-emerald);box-shadow:0 0 0 2px var(--gs-border)}
.b-acc.band-light .b-acc-result{background:var(--gs-card);border-color:var(--gs-border-soft);border-radius:var(--gs-card-radius);box-shadow:none}
.b-acc.band-light .b-acc-sbig,.b-acc.band-light .b-acc-slead{color:var(--gs-emerald)}
.b-acc.band-light .b-acc-err{color:var(--gs-light-error-text);background:var(--gs-light-error-bg);border-color:var(--gs-light-error-text)}
@media(prefers-reduced-motion:reduce){.b-acc-fwrap{transition:none}}
`;

export const puck = {
  label: 'AI Cost Calculator (lead magnet)',
  fields: {
    anchorId: { type: 'text', label: 'Section anchor' },
    kicker: { type: 'text', label: 'Kicker', contentEditable: true },
    heading: { type: 'text', label: 'Heading', contentEditable: true },
    intro: { type: 'textarea', label: 'Intro', contentEditable: true },
    teamLabel: { type: 'text', label: 'Team-size field label' },
    hoursLabel: { type: 'text', label: 'Hours-lost field label' },
    costLabel: { type: 'text', label: 'Hourly-cost field label' },
    defaultTeam: { type: 'number', label: 'Default team size' },
    defaultHours: { type: 'number', label: 'Default hours lost / week' },
    defaultCost: { type: 'number', label: 'Default hourly cost' },
    weeksPerYear: { type: 'number', label: 'Working weeks / year' },
    recoveryPct: { type: 'number', label: 'AI recovery rate (%)' },
    currency: { type: 'text', label: 'Currency symbol' },
    onTheTableLead: { type: 'text', label: 'On-the-table lead', contentEditable: true },
    savingsLead: { type: 'text', label: 'Savings lead', contentEditable: true },
    gateHeading: { type: 'text', label: 'Gate heading', contentEditable: true },
    gateBody: { type: 'textarea', label: 'Gate body', contentEditable: true },
    nameLabel: { type: 'text', label: 'Name label' },
    companyLabel: { type: 'text', label: 'Company label' },
    emailLabel: { type: 'text', label: 'Email label' },
    dataNotice: { type: 'textarea', label: 'Data notice' },
    submitLabel: { type: 'text', label: 'Submit label' },
    sentNote: { type: 'textarea', label: 'Sent note' },
    failNote: { type: 'textarea', label: 'Failed send note' },
    csvFooter: { type: 'textarea', label: 'CSV footer' },
    ctaLabel: { type: 'text', label: 'CTA label' },
    ctaHref: { type: 'text', label: 'CTA link' },
    footnote: { type: 'textarea', label: 'Footnote', contentEditable: true },
    requestLabel: { type: 'text', label: 'Request button (replaces the email gate)' },
    requestHref: { type: 'text', label: 'Request button link' },
  },
  defaultProps: {
    anchorId: '',
    kicker: 'The money on the table',
    heading: 'How much could AI save you?',
    intro: 'Enter three numbers for your team. See what manual work costs you each year, and a rough share AI could give back. A minute’s work to know if it is worth a closer look.',
    teamLabel: 'People affected',
    hoursLabel: 'Hours lost per person, per week',
    costLabel: 'Average hourly cost',
    defaultTeam: 12, defaultHours: 6, defaultCost: 32, weeksPerYear: 46, recoveryPct: 55, currency: '£',
    onTheTableLead: 'That work costs you',
    savingsLead: 'AI could recover about',
    gateHeading: 'See what AI could recover',
    gateBody: 'Add your name and work email to see the figure here and download it.',
    nameLabel: 'Your name', companyLabel: 'Company (optional)', emailLabel: 'Work email',
    dataNotice: 'When you press See the figure, we send Greatstone your name, work email, company if you give it, and a summary of your estimate: the team size, hours and hourly cost you set, and the yearly figures. We may reply once about your estimate. We will not add you to marketing emails.',
    submitLabel: 'See the figure',
    sentNote: 'Thank you. We have a summary of your estimate and may reply once about it.',
    failNote: 'Your estimate is below. We could not pass it to our team just now; email {contact} if you want to talk it through.',
    csvFooter: 'A guide, not a quote. The recovery rate is an assumption. A free Executive Discovery replaces these round numbers with your real ones.',
    ctaLabel: 'Begin the Conversation',
    ctaHref: '#enquire/a-free-executive-discovery',
    footnote: 'A guide, not a quote. The recovery rate is an assumption. A free Executive Discovery replaces these round numbers with your real ones and shows which work to start with.',
  },
  render: (props) => <AiCostCalculator {...props} />,
};

export default AiCostCalculator;

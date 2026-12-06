import { useState, useRef, useEffect, useId } from 'react';
import { useReveal } from './reveal.js';
import { Arrow } from './icons.jsx';
import { safeMailto } from '../lib/safe-url.js';
import { track, getConsent, getAttribution } from '../lib/analytics.js';
import { makeEnquiryClient, enquiryPayload, fireLead, validateEnquiry, INTEREST_OPTIONS, SIZE_BANDS, ROLE_OPTIONS, CONSENT, takePendingInterest } from '../lib/enquiry.mjs';
import { RichTextField } from '../cms/RichTextField.jsx';
import EditableText from './EditableText.jsx'; // inline-on-canvas edit while editing, static RichText on the public site
import { Turnstile, TURNSTILE_KEY } from './Turnstile.jsx';

// the site's own `enquiry` Netlify Function (GRE-1794); on the editor canvas the form never sends
const client = makeEnquiryClient();

// The site's contact address (the footer's default too). The panels after submit always show an address,
// even on a page whose `email` is left empty, so a visitor whose enquiry failed still has a next step.
const FALLBACK_EMAIL = 'dx@greatstonesoftware.co.uk';

const DEFAULT_SECTORS = ['Professional Services', 'Financial Services', 'Healthcare & Life Sciences', 'Retail & E-commerce', 'Manufacturing & Industrial', 'Logistics & Supply Chain', 'Property & Construction', 'Other'];

// small inline icon set for the "Why a diagnostic" assure rows (lime stroke, set in CSS)
const ico = (children) => <svg viewBox="0 0 24 24">{children}</svg>;
const ICONS = {
  check: ico(<><path d="M9 12l2 2 4-4" /><circle cx="12" cy="12" r="9" /></>),
  clock: ico(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  scan: ico(<><path d="M4 7V5a2 2 0 0 1 2-2h2" /><path d="M16 3h2a2 2 0 0 1 2 2v2" /><path d="M20 17v2a2 2 0 0 1-2 2h-2" /><path d="M8 21H6a2 2 0 0 1-2-2v-2" /><circle cx="12" cy="12" r="3" /></>),
};

// The booking page: the booking form beside a short framing aside. On submit it sends the enquiry to the
// `enquiry` function (GRE-654, on Netlify since GRE-1794), which saves it in the studio Inquiries tab and alerts the owner, then
// shows a confirmation. On any failure (offline, no backend, server error) it shows the contact address
// with an email already filled in from the form, so the visitor always has a next step.
export function BookDeepDive({
  id, puck, eyebrow, headline, highlight, body, submitLabel, asideKicker, asideHeading, asideBody,
  asidePoints = [], sectors, email = FALLBACK_EMAIL,
  // The form's own wording used to be hardcoded, which meant the enquiry route could not be reworded
  // without a code change, and the sector question could not be made optional at all. These carry the
  // previous strings as defaults, so any stored page that predates them renders exactly as before.
  sectorLabel = 'Industry', sectorPlaceholder = 'Choose your sector…', sectorRequired = true,
  messageLabel = 'Where does your week go?',
  messagePlaceholder = 'The reports nobody reads. The handoffs that get re-keyed. Tell us what quietly eats the hours.',
  subjectPrefix = 'Diagnostic request', anchorId = '', bookingHref = '#book',
  // GRE-1373 §6: an optional interest choice. No options, no question, so pages saved before it render as they did.
  interestLabel = 'What are you interested in? (optional)', interestPlaceholder = 'Select if it helps', interests,
  // GRE-970 (copy GRE-652 §4.6): editable field labels, an optional size band (no options, no question), a
  // switch for the sector question, the consent line and the two states after sending. The defaults for the
  // labels are the earlier strings, so a page saved before them renders as it did.
  nameLabel = 'Your name', emailLabel = 'Work email', companyLabel = 'Company',
  sizeLabel = 'How many people work there?', sizePlaceholder = 'Select if it helps', sizes, showSector = true,
  // GRE-5194 (wording Harbor GRE-3579): the required "Your role" question. Always asked; its options are fixed.
  roleLabel = 'Your role', rolePlaceholder = 'Choose your role…',
  consent = '',
  sentHeading = 'Thank you. Your enquiry has reached us.',
  sentBody = 'A senior member of the team will reply, usually to suggest a time for a focused thirty-minute call. If it is urgent, email us at',
  sentLinkLabel = 'Read how we work', sentLinkHref = '#go/method',
  failedHeading = 'Your message did not reach us.', failedBody = 'Please email us at', formFields,
}) {
  const editing = puck && puck.isEditing;
  // the industry dropdown is now an editable list (mirrors every other string in this block); fall back
  // to the default sectors if an editor empties it. Tolerates both {label} items and legacy bare strings.
  const optionsOf = (arr) => (Array.isArray(arr) ? arr : []).map((s) =>
    typeof s === 'string' ? { value: s, label: s } : { value: s?.value || s?.label || '', label: s?.label || '' }).filter((s) => s.value && s.label);
  const sectorList = optionsOf(Array.isArray(sectors) && sectors.length ? sectors : DEFAULT_SECTORS);
  const interestList = optionsOf(interests);
  const sizeList = optionsOf(sizes);
  // a "#enquire/<key>" CTA elsewhere chose an option before this page opened: take it once, then bring the form into view
  const [initialInterest] = useState(() => (editing ? '' : takePendingInterest(interestList.map((item) => item.value))));
  useEffect(() => {
    if (!initialInterest || !anchorId || typeof document === 'undefined') return;
    const el = document.getElementById(anchorId);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ref = useReveal([asidePoints.length]);
  const [status, setStatus] = useState('idle'); // 'idle' | 'sending' | 'sent' | 'failed'
  const [errors, setErrors] = useState({}); // { name?, email?, role? } from validateEnquiry, { bot? } from Turnstile
  const [token, setToken] = useState(null); // Cloudflare Turnstile, only when the site has a key
  const [fallbackHref, setFallbackHref] = useState('');
  const sent = status === 'sent' || status === 'failed';
  const uid = useId(); // per-instance id prefix so two BookDeepDive blocks on one page never collide
  // on submit the form is replaced by the confirmation, so the control the user just activated is
  // unmounted; move focus to the confirmation heading (which is a live region) so keyboard + screen-reader
  // users are carried to it and the success is announced, instead of focus falling back to <body>.
  const sentRef = useRef(null);
  useEffect(() => { if (sent && sentRef.current) sentRef.current.focus(); }, [sent]);
  // The email the visitor can send themselves if the save fails: the same prefilled mailto the form used
  // to open. safeMailto guards the editor-set address; subject and body are encodeURIComponent'd.
  const replyTo = safeMailto(email) !== '#' ? email : FALLBACK_EMAIL;
  const composeMailto = (g) => {
    const to = safeMailto(replyTo);
    if (to === '#') return to;
    const nm = g('name'), company = g('company');
    const subject = subjectPrefix + (company ? ' · ' + company : nm ? ' · ' + nm : '');
    const parts = [];
    if (nm) parts.push('Name: ' + nm);
    if (company) parts.push('Company: ' + company);
    if (g('email')) parts.push('Work email: ' + g('email'));
    const role = ROLE_OPTIONS.find((o) => o.value === g('role'));
    if (role) parts.push(roleLabel + ': ' + role.label);
    if (g('size')) parts.push(sizeLabel + ' ' + g('size'));
    if (g('industry')) parts.push(sectorLabel + ': ' + g('industry'));
    if (g('interest')) parts.push('Interest: ' + g('interest'));
    parts.push('', messageLabel, g('week') || '(not specified)');
    return to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(parts.join('\n'));
  };
  const onSubmit = async (e) => {
    e.preventDefault();
    if (status === 'sending' || editing) return;
    const fd = new FormData(e.currentTarget);
    const g = (k) => (fd.get(k) || '').toString().trim();
    const found = validateEnquiry({ name: g('name'), email: g('email'), role: g('role') }, { requireRole: true });
    setErrors(found);
    if (found.name || found.email || found.role) {
      const first = e.currentTarget.querySelector(found.name ? '[name="name"]' : found.email ? '[name="email"]' : '[name="role"]');
      if (first && first.focus) first.focus();
      return;
    }
    if (!e.currentTarget.reportValidity()) return;
    if (TURNSTILE_KEY && !token) { setErrors({ bot: 'Please wait for the check above to finish, then try again.' }); return; }
    setFallbackHref(composeMailto(g));
    setStatus('sending');
    const attribution = getAttribution();
    const page = typeof window !== 'undefined' ? window.location.pathname + window.location.hash : '';
    const out = await client.send(enquiryPayload({
      name: g('name'), company: g('company'), email: g('email'), role: g('role'), size_band: g('size'), industry: g('industry'), interest: g('interest'), message: g('week'), website: g('website'), turnstile: token,
    }, attribution, page));
    if (out.ok) fireLead({ track, getConsent, attribution });
    setStatus(out.ok ? 'sent' : 'failed');
  };
  return (
    <section ref={ref} className="b-book" id={anchorId || undefined}>
      <div className="wrap">
        <div className="grid b-book-grid" data-reveal>
          <div className="card book-card">
            {(editing || (eyebrow && eyebrow !== headline)) ? <span className="kicker b-book-eyebrow"><EditableText editing={editing} id={id} field="eyebrow" value={eyebrow} as="span" singleLine placeholder="Eyebrow…" /></span> : null}
            <h2 className="h3 b-book-card-head"><EditableText editing={editing} id={id} field="headline" value={headline} as="span" singleLine placeholder="Headline…" />{highlight ? <> <span className="accent">{highlight}</span></> : null}</h2>
            <EditableText editing={editing} id={id} field="body" value={body} as="p" className="b-book-card-intro muted" placeholder="Body…" />
            {status === 'sent' ? (
              <div className="book-sent" role="status" aria-live="polite">
                <h3 ref={sentRef} tabIndex={-1}>{sentHeading}</h3>
                <p>{sentBody} <a className="b-book-inline" href={safeMailto(replyTo)}>{replyTo}</a>.</p>
                {sentLinkLabel && sentLinkHref ? <a className="b-cta ghost" href={sentLinkHref}>{sentLinkLabel}<Arrow /></a> : null}
              </div>
            ) : status === 'failed' ? (
              <div className="book-sent" role="alert">
                <h3 ref={sentRef} tabIndex={-1}>{failedHeading}</h3>
                {/* the link opens an email with the visitor's answers already filled in */}
                <p>{failedBody} <a className="b-book-inline" href={fallbackHref || safeMailto(replyTo)}>{replyTo}</a>.</p>
              </div>
            ) : (
              <>
                {/* the one-click path the rest of the site uses: #book opens the Calendly popup (App's
                    global handler), so the booking page itself books instantly; the form stays as "tell us first".
                    Secondary (ghost) style: Send Enquiry is the one primary action in the card (GRE-659 review) */}
                <a className="b-cta ghost b-book-instant" href={bookingHref}>Pick a time now<Arrow /></a>
                <div className="b-book-or">or tell us first</div>
                <form onSubmit={onSubmit} noValidate aria-busy={status === 'sending' ? 'true' : undefined}>
                {/* honeypot: hidden from people and screen readers; a bot that fills it is dropped by the function */}
                <div className="b-book-hp" aria-hidden="true"><label htmlFor={uid + 'website'}>Website</label><input id={uid + 'website'} name="website" type="text" tabIndex={-1} autoComplete="off" /></div>
                <div className="field-row">
                  <div className="field"><label htmlFor={uid + 'name'}>{nameLabel}</label><input className="fld" id={uid + 'name'} name="name" type="text" required aria-required="true" placeholder={formFields?.name?.placeholder || 'Jane Stonewell'} autoComplete="name"
                    onChange={() => { if (errors.name) setErrors((x) => ({ ...x, name: '' })); }} aria-invalid={errors.name ? 'true' : undefined} aria-describedby={errors.name ? uid + 'name-err' : undefined} />
                    {errors.name ? <p className="b-book-err" id={uid + 'name-err'} role="alert">{errors.name}</p> : null}</div>
                  <div className="field"><label htmlFor={uid + 'email'}>{emailLabel}</label><input className="fld" id={uid + 'email'} name="email" type="email" required aria-required="true" placeholder={formFields?.email?.placeholder || 'jane@stonewell.co'} autoComplete="email"
                    onChange={() => { if (errors.email) setErrors((x) => ({ ...x, email: '' })); }} aria-invalid={errors.email ? 'true' : undefined} aria-describedby={errors.email ? uid + 'email-err' : undefined} />
                    {errors.email ? <p className="b-book-err" id={uid + 'email-err'} role="alert">{errors.email}</p> : null}</div>
                </div>
                <div className="field-row field-row-end">
                  {(!formFields || formFields.company) ? <div className="field"><label htmlFor={uid + 'company'}>{companyLabel}</label><input className="fld" id={uid + 'company'} name="company" type="text" placeholder={formFields?.company?.placeholder || 'Stonewell & Co.'} autoComplete="organization" required={!!formFields?.company?.required} /></div> : null}
                  {sizeList.length && (!formFields || formFields.size) ? (
                    <div className="field"><label htmlFor={uid + 'size'}>{sizeLabel}</label>
                      <select className="fld" id={uid + 'size'} name="size" defaultValue="" required={!!formFields?.size?.required}><option value="">{sizePlaceholder}</option>{sizeList.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
                    </div>
                  ) : null}
                </div>
                <div className="field"><label htmlFor={uid + 'role'}>{roleLabel}</label>
                  <select className="fld" id={uid + 'role'} name="role" defaultValue="" required aria-required="true"
                    onChange={() => { if (errors.role) setErrors((x) => ({ ...x, role: '' })); }} aria-invalid={errors.role ? 'true' : undefined} aria-describedby={errors.role ? uid + 'role-err' : undefined}>
                    <option value="" disabled>{rolePlaceholder}</option>{ROLE_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
                  {errors.role ? <p className="b-book-err" id={uid + 'role-err'} role="alert">{errors.role}</p> : null}</div>
                {/* Optional by default now. Forcing a visitor to classify their own sector before they may
                    say hello is a qualification barrier, and the placeholder stays selectable so choosing
                    nothing is a real answer rather than a dead first option. The contact page hides it (§4.6). */}
                {(formFields ? !!formFields.sector : showSector) ? (
                  <div className="field"><label htmlFor={uid + 'industry'}>{sectorLabel}</label>
                    <select className="fld" id={uid + 'industry'} name="industry" {...((formFields?.sector?.required ?? sectorRequired) ? { required: true, 'aria-required': 'true' } : null)} defaultValue=""><option value="" disabled={!!(formFields?.sector?.required ?? sectorRequired)}>{sectorPlaceholder}</option>{sectorList.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
                  </div>
                ) : null}
                {interestList.length && (!formFields || formFields.interest) ? (
                  <div className="field"><label htmlFor={uid + 'interest'}>{interestLabel}</label>
                    <select className="fld" id={uid + 'interest'} name="interest" defaultValue={initialInterest} required={!!formFields?.interest?.required}><option value="">{interestPlaceholder}</option>{interestList.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
                  </div>
                ) : null}
                {(!formFields || formFields.message) ? <div className="field"><label htmlFor={uid + 'week'}>{messageLabel}</label>
                  <textarea className="fld" id={uid + 'week'} name="week" placeholder={messagePlaceholder} required={!!formFields?.message?.required} />
                </div> : null}
                {editing || consent ? <EditableText editing={editing} id={id} field="consent" value={consent} as="p" className="b-book-consent" placeholder="Consent line…" /> : null}
                {editing ? null : <Turnstile onToken={(t) => { setToken(t); if (t) setErrors((x) => (x.bot ? { ...x, bot: '' } : x)); }} className="b-book-turnstile" />}
                {errors.bot ? <p className="b-book-err" role="alert">{errors.bot}</p> : null}
                <button className="b-cta book-submit" type="submit" disabled={status === 'sending'}>{status === 'sending' ? 'Sending…' : submitLabel}<Arrow /></button>
              </form>
              </>
            )}
          </div>

          <aside className="book-aside">
            <EditableText editing={editing} id={id} field="asideKicker" value={asideKicker} as="span" className="kicker" singleLine placeholder="Aside kicker…" />
            <EditableText editing={editing} id={id} field="asideHeading" value={asideHeading} as="h3" className="h3" singleLine placeholder="Aside heading…" />
            <EditableText editing={editing} id={id} field="asideBody" value={asideBody} as="p" className="b-book-aside-body" placeholder="Aside intro…" />
            <div className="b-book-assure-list">
              {asidePoints.map((p, i) => (
                <div className="b-book-assure" key={i}>
                  <span className="b-book-ai" aria-hidden="true">{ICONS[p.icon] || ICONS.check}</span>
                  <div>
                    <EditableText editing={editing} id={id} arrayField="asidePoints" index={i} field="title" value={p.title} as="div" className="b-book-at" singleLine placeholder="Title…" />
                    <EditableText editing={editing} id={id} arrayField="asidePoints" index={i} field="text" value={p.text} as="div" className="b-book-ad" placeholder="Description…" />
                  </div>
                </div>
              ))}
            </div>
            {/* only with an address: the contact page leaves it empty until the public address is decided, and an
                empty link has no accessible name (axe link-name, GRE-659 a11y pass) */}
            {email ? <a className="b-book-mail" href={safeMailto(email)}>{email}</a> : null}
          </aside>
        </div>
      </div>
    </section>
  );
}

export const css = `
.b-book{padding:clamp(56px,9vw,120px) 0;position:relative}
.b-book-grid{grid-template-columns:1.15fr .85fr;gap:clamp(24px,4vw,56px);align-items:start}
/* heading + intro now live inside the card (faithful to live: h2.h3 + .muted intro right after the template note) */
.b-book-eyebrow{display:block;margin:.9rem 0 .35rem}
.b-book-card-head{font-size:clamp(1.3rem,2.4vw,2rem);font-weight:800;line-height:1.04;letter-spacing:-.02em}
.b-book-card-intro{margin:.6rem 0 1.8rem;color:var(--gs-text-muted)}
@media(max-width:860px){.b-book-grid{grid-template-columns:1fr}}
.book-card{padding:clamp(26px,3.4vw,44px)}
.field{margin-bottom:1.2rem}.field:last-of-type{margin-bottom:0}
.field label{display:block;font-size:.74rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--gs-muted);margin-bottom:.5rem}
.field-row{display:grid;grid-template-columns:1fr 1fr;gap:1.2rem;margin-bottom:1.2rem}
.field-row .field{margin-bottom:0}
/* a label that wraps (the size question) must not push its input out of line with its neighbour's */
.field-row-end{align-items:end}
@media(max-width:520px){.field-row{grid-template-columns:1fr}}
.fld{width:100%;font-family:inherit;font-size:.98rem;color:var(--gs-text);background:rgba(255,255,255,.03);border:1px solid var(--gs-border-soft);border-radius:10px;padding:.8em .9em;transition:border-color .25s var(--gs-ease),background .25s var(--gs-ease),box-shadow .25s var(--gs-ease)}
.fld::placeholder{color:var(--gs-faint)}
textarea.fld{resize:vertical;min-height:120px;line-height:1.55}
select.fld{appearance:none;-webkit-appearance:none;cursor:pointer;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23c8ff00' stroke-width='2.5'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 1em center;padding-right:2.6em}
select.fld option{background:#1b1f1d;color:var(--gs-text)}
.fld:focus{outline:none;border-color:var(--gs-accent-mid,rgba(200,255,0,.4));background:rgba(200,255,0,.04);box-shadow:0 0 0 3px var(--gs-accent-mid,rgba(200,255,0,.4))}
.book-submit{margin-top:1.8rem;width:100%;justify-content:center}
.b-book-instant{width:100%;justify-content:center;margin-bottom:18px}
.b-book-or{display:flex;align-items:center;gap:12px;margin:0 0 18px;color:var(--gs-faint);font-size:.74rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase}
.b-book-or::before,.b-book-or::after{content:"";flex:1;height:1px;background:var(--gs-border-soft)}
.book-submit[disabled]{opacity:.7;cursor:progress}
.b-book-err{margin:.45rem 0 0;font-size:.86rem;color:#ffb4a8}
.b-book-consent{margin:1.4rem 0 0;font-size:.86rem;line-height:1.55;color:var(--gs-text-muted)}
.b-book-turnstile{margin:1.4rem 0 0;min-height:65px}
.b-book-consent a,.b-book-inline{color:var(--gs-accent);border-bottom:1px solid var(--gs-border);overflow-wrap:anywhere}
.book-sent .b-cta{margin-top:4px}
.b-book-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.book-sent{text-align:center;padding:18px 0}
.book-sent h3{font-size:1.4rem;font-weight:800}
.book-sent p{margin:12px auto 22px;color:var(--gs-muted);max-width:42ch;line-height:1.6}
.book-aside .h3{margin:.5rem 0 .6rem}
.b-book-aside-body{margin-bottom:1.4rem;color:var(--gs-muted);font-size:.96rem;line-height:1.6}
/* iconed "Why a diagnostic" assure rows (faithful to the live .assure: 34px lime icon tile + title + desc) */
.b-book-assure{display:flex;gap:.9rem;align-items:flex-start;padding:1rem 0;border-bottom:1px solid var(--gs-border-soft)}
.b-book-assure:last-of-type{border-bottom:0}
.b-book-ai{flex:0 0 auto;width:34px;height:34px;border-radius:9px;display:grid;place-items:center;
  background:var(--gs-accent-soft);border:1px solid var(--gs-border)}
.b-book-ai svg{width:17px;height:17px;stroke:var(--gs-accent);fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.b-book-at{font-weight:700;font-size:.96rem}
.b-book-ad{margin-top:2px;font-size:.86rem;color:var(--gs-text-muted);line-height:1.5}
.b-book-mail{display:inline-block;overflow-wrap:anywhere;margin-top:22px;color:var(--gs-accent);font-weight:700;border-bottom:1px solid var(--gs-border);padding-bottom:3px}
/* GRE-5194 (John: "like how the landing page looks"): the home page's panel language, scoped to this
   block because .field/.fld are shared with other forms. The faint tide rings behind the section, the
   emerald-to-ink panel with a lime hairline (the landing's proof and close panels), a heavy heading,
   sentence-case labels, deeper fields and the landing's lime pill. */
.b-book{isolation:isolate;overflow:hidden}
.b-book::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;
  background:repeating-radial-gradient(circle at 0 100%,transparent 0 34px,rgba(58,140,100,.12) 34px 35px);
  -webkit-mask-image:linear-gradient(90deg,#000,transparent 60%);mask-image:linear-gradient(90deg,#000,transparent 60%)}
.b-book .book-card{position:relative;overflow:hidden;border:1px solid rgba(200,255,0,.35);border-radius:18px;
  background:linear-gradient(150deg,rgba(27,80,57,.5),rgba(18,18,18,.86) 62%);box-shadow:0 30px 80px rgba(0,0,0,.35)}
.b-book .book-card::before{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border:1px solid rgba(78,205,196,.2);border-radius:50%;
  box-shadow:0 0 0 26px rgba(78,205,196,.035),0 0 0 54px rgba(78,205,196,.025);pointer-events:none}
.b-book .book-card>*{position:relative}
.b-book .b-book-eyebrow,.b-book .book-aside .kicker{color:var(--gs-lime);font-size:12px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
.b-book .b-book-card-head{font-size:clamp(1.9rem,3.2vw,2.75rem);font-weight:900;line-height:1.06;letter-spacing:-.045em}
.b-book .b-book-card-head .accent{color:var(--gs-lime)}
.b-book .b-book-card-intro{font-size:1.02rem;line-height:1.6;color:#c4c8c1}
.b-book .field label{font-size:.86rem;font-weight:700;letter-spacing:0;text-transform:none;color:#e6ece6}
.b-book .fld{background-color:rgba(0,0,0,.32);border-color:rgba(255,255,255,.14);border-radius:12px;padding:.9em 1em;min-height:50px}
.b-book textarea.fld{min-height:128px}
.b-book .fld:hover{border-color:rgba(255,255,255,.25)}
.b-book .fld:focus{border-color:var(--gs-lime);background-color:rgba(0,0,0,.4);box-shadow:0 0 0 3px rgba(200,255,0,.22)}
.b-book .fld[aria-invalid="true"]{border-color:#ffb4a8}
.b-book select.fld option{background:#101411}
.b-book .b-book-or{color:#9ca29b}
.b-book .b-book-or::before,.b-book .b-book-or::after{background:rgba(255,255,255,.14)}
.b-book .b-cta{border-radius:100px;min-height:50px;font-size:.92rem;font-weight:800;letter-spacing:0;text-transform:none}
.b-book .book-submit:hover{box-shadow:0 8px 30px rgba(200,255,0,.26)}
.b-book .b-book-consent{color:#9ca29b}
.b-book .book-aside{padding-top:clamp(0px,2vw,24px)}
.b-book .book-aside .h3{font-size:clamp(1.6rem,2.6vw,2.2rem);font-weight:900;line-height:1.1;letter-spacing:-.04em}
.b-book .b-book-aside-body{color:#c4c8c1;font-size:1rem}
.b-book .b-book-assure{border-bottom-color:rgba(200,255,0,.18)}
.b-book .b-book-ai{width:40px;height:40px;border-radius:50%;background:transparent;border-color:var(--gs-lime)}
.b-book .b-book-at{font-size:1.02rem}
.b-book .b-book-ad{color:#c4c8c1;font-size:.92rem}
`;

const PT = (title, text) => ({ title, text });

export const puck = {
  label: 'Booking form',
  fields: {
    eyebrow: { type: 'custom', label: 'Eyebrow', render: (props) => <RichTextField {...props} variant="eyebrow" /> },
    headline: { type: 'custom', label: 'Headline', render: (props) => <RichTextField {...props} variant="heading" /> },
    highlight: { type: 'text', label: 'Highlighted word', contentEditable: true },
    body: { type: 'custom', label: 'Body', render: (props) => <RichTextField {...props} /> },
    submitLabel: { type: 'text', label: 'Submit button' },
    nameLabel: { type: 'text', label: 'Name label' },
    emailLabel: { type: 'text', label: 'Email label' },
    companyLabel: { type: 'text', label: 'Organisation label' },
    roleLabel: { type: 'text', label: 'Role question label (always asked, required)' },
    rolePlaceholder: { type: 'text', label: 'Role question placeholder' },
    sizeLabel: { type: 'text', label: 'Size question label' },
    sizePlaceholder: { type: 'text', label: 'Size question placeholder' },
    showSector: { type: 'radio', label: 'Sector question', options: [
      { label: 'Show', value: true }, { label: 'Hide', value: false },
    ]},
    sectorLabel: { type: 'text', label: 'Sector question label' },
    sectorPlaceholder: { type: 'text', label: 'Sector question placeholder' },
    sectorRequired: { type: 'radio', label: 'Sector answer is', options: [
      { label: 'Optional', value: false }, { label: 'Required', value: true },
    ]},
    interestLabel: { type: 'text', label: 'Interest question label' },
    interestPlaceholder: { type: 'text', label: 'Interest question placeholder' },
    messageLabel: { type: 'text', label: 'Message question label' },
    messagePlaceholder: { type: 'text', label: 'Message placeholder' },
    subjectPrefix: { type: 'text', label: 'Email subject prefix' },
    consent: { type: 'custom', label: 'Consent line (above the button)', render: (props) => <RichTextField {...props} /> },
    sentHeading: { type: 'text', label: 'After sending: heading' },
    sentBody: { type: 'textarea', label: 'After sending: text (the contact address follows it)' },
    sentLinkLabel: { type: 'text', label: 'After sending: link label' },
    sentLinkHref: { type: 'text', label: 'After sending: link' },
    failedHeading: { type: 'text', label: 'Send failed: heading' },
    failedBody: { type: 'text', label: 'Send failed: text (the contact address follows it)' },
    anchorId: { type: 'text', label: 'Anchor id (lets a link jump here, e.g. enquiry)' },
    asideKicker: { type: 'custom', label: 'Aside kicker', render: (props) => <RichTextField {...props} variant="eyebrow" /> },
    asideHeading: { type: 'custom', label: 'Aside heading', render: (props) => <RichTextField {...props} variant="heading" /> },
    asideBody: { type: 'custom', label: 'Aside intro', render: (props) => <RichTextField {...props} /> },
    email: { type: 'text', label: 'Contact email' },
    // array fields LAST — Puck mis-slots custom fields placed before an array when other fields
    // follow it (see memory "puck-slot-misdetection-inline-editing")
    asidePoints: {
      type: 'array', label: 'Assurance rows',
      arrayFields: {
        icon: { type: 'select', label: 'Icon', options: [{ label: 'Check', value: 'check' }, { label: 'Clock', value: 'clock' }, { label: 'Scan', value: 'scan' }] },
        title: { type: 'custom', label: 'Title', render: (props) => <RichTextField {...props} variant="heading" /> },
        text: { type: 'custom', label: 'Description', render: (props) => <RichTextField {...props} /> },
      },
      defaultItemProps: { icon: 'check', title: 'A point', text: 'detail.' },
      getItemSummary: (item) => item.title || 'Point',
    },
    sizes: {
      type: 'array', label: 'Size options (dropdown; empty hides the question)',
      arrayFields: { label: { type: 'text', label: 'Option' } },
      defaultItemProps: { label: 'Option' },
      getItemSummary: (item) => item.label || 'Option',
    },
    interests: {
      type: 'array', label: 'Interest options (dropdown; empty hides the question)',
      arrayFields: { label: { type: 'text', label: 'Option' } },
      defaultItemProps: { label: 'Option' },
      getItemSummary: (item) => item.label || 'Option',
    },
    sectors: {
      type: 'array', label: 'Industry options (dropdown)',
      arrayFields: { label: { type: 'text', label: 'Sector' } },
      defaultItemProps: { label: 'Sector' },
      getItemSummary: (item) => item.label || 'Sector',
    },
  },
  defaultProps: {
    // BookDeepDive is in the rebuilt site's working set, so its defaults are what an editor gets when
    // they add an enquiry form to a NEW page. They used to sell the retired Diagnostic proposition,
    // which would have reintroduced it silently. The contact page overrides all of these anyway.
    eyebrow: '',
    headline: 'Send an Enquiry', highlight: '',
    body: 'Tell us as much or as little as you would like. We only need your name, email and role.',
    submitLabel: 'Send enquiry',
    nameLabel: 'Your name (required)', emailLabel: 'Work email (required)', companyLabel: 'Organisation',
    roleLabel: 'Your role (required)', rolePlaceholder: 'Choose your role…',
    sizeLabel: 'How many people work there?', sizePlaceholder: 'Select if it helps', sizes: SIZE_BANDS.map((label) => ({ label })),
    showSector: false,
    sectorLabel: 'Industry', sectorPlaceholder: 'Choose your sector…', sectorRequired: false,
    messageLabel: 'Which work would you most like to get time back from?',
    messagePlaceholder: 'For example: weekly reporting, proposals, social content, research',
    consent: CONSENT,
    sentHeading: 'Thank you. Your enquiry has reached us.',
    sentBody: 'A senior member of the team will reply, usually to suggest a time for a focused thirty-minute call. If it is urgent, email us at',
    sentLinkLabel: 'Read how we work', sentLinkHref: '#go/method',
    failedHeading: 'Your message did not reach us.', failedBody: 'Please email us at',
    subjectPrefix: 'Enquiry', anchorId: '',
    asideKicker: 'What happens next',
    asideHeading: 'A considered reply, not a sales sequence.',
    asideBody: 'Every enquiry is read by the team. We reply with a view on whether we can genuinely help, and say so plainly when we cannot.',
    asidePoints: [
      { icon: 'check', title: 'Read by the team', text: 'Not routed into an automated nurture sequence.' },
      { icon: 'clock', title: 'A considered response', text: 'We would rather reply well than reply instantly.' },
      { icon: 'scan', title: 'No obligation', text: 'A conversation is a conversation. Nothing follows it unless you want it to.' },
    ],
    interestLabel: 'What are you interested in? (optional)', interestPlaceholder: 'Select if it helps',
    interests: INTEREST_OPTIONS.map((label) => ({ label })),
    sectors: DEFAULT_SECTORS.map((label) => ({ label })),
    email: 'dx@greatstonesoftware.co.uk',
  },
  render: (props) => <BookDeepDive {...props} />,
};

export default BookDeepDive;

import { RichTextField } from '../cms/RichTextField.jsx';
import EditableText from './EditableText.jsx';
import { DxHeroWorkflow, css as workflowCss } from './DxHeroWorkflow.jsx';

// The five approved steps are shared method language (18 Nov copy pass, John 27 Nov). Editors can change the
// introduction and invitation, while the order and claims stay consistent. A step with no tag shows none: the
// Playbook goes up untagged until John confirms it is a paid deliverable.
export const STEPS = [
  { name: 'Executive discovery', tag: 'Free', text: 'A conversation with our senior team about where your business wants to go, and what is in the way of getting there: the processes, systems and habits that slow you down. Led by people, not software.' },
  { name: 'Initial assessment', tag: 'Free', text: 'Where technology and AI could help, with an indicative scope, no commitment.' },
  { name: 'Deep dive', tag: 'Paid', text: 'We look closely at how the work is really done, with the people who do it, not only with leaders. Every role has its say. We map who does what and where the work gets stuck. This step begins after a written scope is agreed. You come away with a clear picture of what to change first, and why.' },
  { name: 'Playbook', tag: '', text: 'Your DX playbook: the plan for your transformation, written for your business alone. It sets the priorities, the order, who owns each change and how you will know it is working. It is the most strategic thing we deliver, and it is yours to keep, whoever builds it.' },
  { name: 'Build', tag: 'Where it fits', text: 'We put the playbook into practice one step at a time: the systems, the automation and the AI your team will use. A person on your side approves the work at the points you choose. If it helps, we keep running it for you as a managed service.' },
];
// The line above step 01 (site-wide narrative sweep, John 27 Nov).
export const STEPS_LEAD = 'Strategy first. Each step ties what we build to the goals you set.';
// The eight pillars of the Greatstone Method, each with Prism's icon (GRE-6538: 24 grid, 1.75 stroke). The name
// is always visible text, so the meaning never depends on hover; the icon is decoration.
export const PILLARS = [
  ['People', <><circle cx="9" cy="8" r="3.25" /><path d="M3.5 19.5v-1A4.5 4.5 0 0 1 8 14h2a4.5 4.5 0 0 1 4.5 4.5v1" /><path d="M15.5 4.9a3.25 3.25 0 0 1 0 6.2" /><path d="M17.5 14.2a4.5 4.5 0 0 1 3 4.3v1" /></>],
  ['Communication', <><path d="M4 4.5h10A1.5 1.5 0 0 1 15.5 6v5.5A1.5 1.5 0 0 1 14 13H8.5L5 16v-3H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5z" /><path d="M18.5 8.5H20A1.5 1.5 0 0 1 21.5 10v5.5A1.5 1.5 0 0 1 20 17h-1v3l-3.5-3H11a1.5 1.5 0 0 1-1.5-1.5V16" /></>],
  ['Innovation', <><path d="M9 18.5h6" /><path d="M10 21.5h4" /><path d="M12 2.5a6 6 0 0 0-3.6 10.8c.7.55 1.1 1.35 1.1 2.2h5c0-.85.4-1.65 1.1-2.2A6 6 0 0 0 12 2.5z" /></>],
  ['Data', <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" /><path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" /><path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" /></>],
  ['Customer', <><circle cx="12" cy="12" r="9.25" /><circle cx="12" cy="10" r="3" /><path d="M6.6 18.6a6 6 0 0 1 10.8 0" /></>],
  ['Competition', <><path d="M8 3.5h8V9a4 4 0 0 1-8 0z" /><path d="M8 5.5H5.5A1.5 1.5 0 0 0 4 7a3.5 3.5 0 0 0 3.5 3.5h.8" /><path d="M16 5.5h2.5A1.5 1.5 0 0 1 20 7a3.5 3.5 0 0 1-3.5 3.5h-.8" /><path d="M12 13v4" /><path d="M8 20.5h8" /><path d="M9.5 20.5V19a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v1.5" /></>],
  ['Technology', <><rect x="6" y="6" width="12" height="12" rx="2" /><rect x="9.5" y="9.5" width="5" height="5" rx=".75" /><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5" /></>],
  ['Value', <><path d="M7 3.5h10L21 9l-9 11.5L3 9z" /><path d="M3 9h18" /><path d="M10 3.5 8.5 9 12 20.5 15.5 9 14 3.5" /></>],
];

export function DxConsultancyMethod({ id, puck, eyebrow, heading, headingLevel = 'h1', body, illustration = 'none', principleKicker, principleLead, principleBody, secondStepNote, closeHeading, closeBody, introOnly = false }) {
  const editing = !!puck?.isEditing;
  const introHeading = headingLevel === 'h2' ? 'h2' : 'h1';
  const StepHeading = headingLevel === 'h2' ? 'h3' : 'h2';
  return <section id="consultancy-method" className="b-dx-method gs-rhythm">
    <div className="wrap">
      <div className={`b-dx-method-top${illustration === 'workflow' ? ' has-workflow' : ''}`}>
        <header className="b-dx-method-intro">
          <EditableText editing={editing} id={id} field="eyebrow" value={eyebrow} as="p" className="kicker" singleLine />
          <EditableText editing={editing} id={id} field="heading" value={heading} as={introHeading} className="h1" singleLine />
          <EditableText editing={editing} id={id} field="body" value={body} as="p" className="muted" />
        </header>
        {illustration === 'workflow' ? <DxHeroWorkflow still={editing} /> : null}
      </div>
      {!introOnly && <>{principleLead ? <div className="b-dx-method-principle">
        <EditableText editing={editing} id={id} field="principleKicker" value={principleKicker} as="p" className="kicker" singleLine />
        <EditableText editing={editing} id={id} field="principleLead" value={principleLead} as="p" />
        <ul className="b-dx-method-pillars" aria-label="The eight pillars">
          {PILLARS.map(([name, icon]) => <li key={name}><span aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" focusable="false">{icon}</svg></span>{name}</li>)}
        </ul>
        <EditableText editing={editing} id={id} field="principleBody" value={principleBody} as="p" />
      </div> : null}
      <nav className="b-dx-method-overview" aria-label="Method steps">
        {STEPS.map((step, index) => <a key={step.name} href={`#dx-step-${index + 1}`}>
          <strong>{step.name}</strong>{step.tag ? <span>{step.tag}</span> : null}
        </a>)}
      </nav>
      <p className="b-dx-method-lead">{STEPS_LEAD}</p>
      <ol className="b-dx-method-steps" aria-label="Our five steps">
        {STEPS.map((step, index) => <li key={step.name} id={`dx-step-${index + 1}`}>
          <span className="b-dx-method-number" aria-hidden="true">0{index + 1}</span>
          <div><div className="b-dx-method-title"><StepHeading>{step.name}</StepHeading>{step.tag ? <span>{step.tag}</span> : null}</div><p>{step.text}</p>{index === 1 && secondStepNote ? <EditableText editing={editing} id={id} field="secondStepNote" value={secondStepNote} as="p" className="b-dx-method-note" /> : null}</div>
        </li>)}
      </ol></>}
      {(closeHeading || closeBody) && <div className="b-dx-method-close">
        <EditableText editing={editing} id={id} field="closeHeading" value={closeHeading} as="h2" singleLine />
        <EditableText editing={editing} id={id} field="closeBody" value={closeBody} as="p" />
        <a className="b-cta" href="#enquire/a-free-executive-discovery">Begin the Conversation</a>
      </div>}
    </div>
  </section>;
}

export const css = workflowCss + `
.b-dx-method{padding:clamp(80px,10vw,144px) 0 72px;color:var(--gs-text);scroll-margin-top:90px}
.b-dx-method-intro{max-width:860px;margin-bottom:clamp(48px,7vw,88px)}
.b-dx-method-top.has-workflow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,560px);gap:48px;align-items:center;margin-bottom:clamp(48px,7vw,88px)}
.b-dx-method-top.has-workflow .b-dx-method-intro{margin-bottom:0}
.b-dx-method-top.has-workflow .b-dx-method-intro p:last-child{max-width:46ch}
.b-dx-method-principle{max-width:none;margin:0 0 clamp(40px,6vw,72px);padding:clamp(22px,3vw,32px);background:var(--gs-card);border:1px solid var(--gs-border);border-radius:16px}
.b-dx-method-principle .kicker{margin:0 0 12px}
.b-dx-method-principle p{margin:0;max-width:70ch;font-size:clamp(1rem,1.5vw,1.12rem);line-height:1.7;color:var(--gs-text)}
.b-dx-method-pillars{list-style:none;padding:0;margin:24px 0;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:14px}
.b-dx-method-pillars li{display:flex;flex-direction:column;align-items:center;gap:12px;padding:20px 4px 18px;min-width:0;background:var(--gs-card);border:1px solid var(--gs-border-soft);border-radius:16px;font-size:.8125rem;letter-spacing:-.01em;font-weight:700;line-height:1.25;color:var(--gs-text);text-align:center}
.b-dx-method-pillars span{flex:none;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:rgba(200,255,0,.08);border:1px solid rgba(200,255,0,.18);color:var(--gs-accent)}
.b-dx-method-intro h1{margin:16px 0 22px;font-size:clamp(2.7rem,6vw,4.5rem);line-height:1.04;letter-spacing:-.035em}
.b-dx-method-intro h2{margin:16px 0 22px;font-size:clamp(2rem,4vw,2.75rem);line-height:1.08;letter-spacing:-.025em}
.b-dx-method-intro p:last-child{max-width:66ch;font-size:clamp(1rem,1.6vw,1.2rem);line-height:1.7}
.b-dx-method-overview{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:clamp(64px,8vw,110px)}
.b-dx-method-overview a{display:flex;flex-direction:column;gap:12px;justify-content:space-between;padding:20px;min-height:100px;background:var(--gs-card);color:var(--gs-text);text-decoration:none;border:1px solid var(--gs-border-soft);border-radius:24px;transition:transform var(--gs-dur-standard) var(--gs-ease),border-color var(--gs-dur-standard)}
.b-dx-method-overview a:hover{transform:translateY(-4px);background:var(--gs-card-hover);border-color:var(--gs-border-strong)}
.b-dx-method-overview strong{font-size:clamp(.9rem,1.2vw,1.1rem);line-height:1.3}
.b-dx-method-overview span{color:var(--gs-accent);font-size:.72rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.b-dx-method-lead{max-width:66ch;margin:0 0 clamp(24px,3vw,36px);font-size:clamp(1.1rem,1.8vw,1.35rem);font-weight:700;line-height:1.5;color:var(--gs-text)}
.b-dx-method-steps{list-style:none;margin:0;padding:0;border-top:1px solid var(--gs-border)}
.b-dx-method-steps li{display:grid;grid-template-columns:clamp(70px,11vw,170px) minmax(0,1fr);gap:24px;padding:clamp(30px,4vw,56px) 0;border-bottom:1px solid var(--gs-border);scroll-margin-top:100px}
.b-dx-method-number{color:var(--gs-accent);font-size:clamp(1.5rem,2.5vw,2.5rem);font-weight:700;line-height:1.1}
.b-dx-method-title{display:flex;align-items:baseline;flex-wrap:wrap;gap:12px 20px;margin-bottom:18px}
.b-dx-method-title h2,.b-dx-method-title h3{font-size:clamp(1.5rem,2.6vw,2.5rem);line-height:1.15;margin:0;letter-spacing:-.025em}
.b-dx-method-title span{font-size:.78rem;font-weight:700;color:var(--gs-accent);text-transform:uppercase;letter-spacing:.08em}
.b-dx-method-steps p{max-width:70ch;color:var(--gs-text-muted);line-height:1.7;margin:0}
.b-dx-method-steps .b-dx-method-note{margin-top:14px;color:var(--gs-text)}
.b-dx-method-close{max-width:760px;margin:clamp(72px,9vw,120px) auto 0;text-align:center}
.b-dx-method-close h2{font-size:clamp(2rem,4vw,3.5rem);line-height:1.1;margin:0 0 20px}
.b-dx-method-close p{color:var(--gs-text-muted);line-height:1.7;font-size:1.1rem;margin:0 0 32px}
.b-dx-method-close .b-cta{display:inline-block;background:var(--gs-accent);color:#111;padding:14px 22px;border-radius:100px;font-weight:800;text-decoration:none}
.b-dx-method a:focus-visible{outline:2px solid var(--gs-accent);outline-offset:5px}
@media(prefers-reduced-motion:reduce){.b-dx-method-overview a:hover{transform:none}}
@media(max-width:1080px){.b-dx-method-top.has-workflow{grid-template-columns:minmax(0,1fr);gap:40px}.b-dx-method-top.has-workflow .dxh{justify-self:start}.b-dx-method-pillars{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:600px){.b-dx-method-principle{padding:20px 16px}.b-dx-method-pillars{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.b-dx-method-pillars li{gap:8px;padding:14px 6px 12px;border-radius:14px}.b-dx-method-pillars span{width:40px;height:40px;border-radius:12px}.b-dx-method-pillars svg{width:22px;height:22px}}
@media(max-width:700px){.b-dx-method{padding:72px 0 48px}.b-dx-method-overview{grid-template-columns:repeat(2,minmax(0,1fr))}.b-dx-method-overview a:last-child{grid-column:1/-1}.b-dx-method-overview a{min-height:88px;padding:16px}.b-dx-method-steps li{grid-template-columns:42px minmax(0,1fr);gap:14px}.b-dx-method-title{display:block}.b-dx-method-title span{display:inline-block;margin-top:10px}}
`;

export const puck = {
  label: 'DX Consultancy Method',
  fields: {
    eyebrow: { type: 'custom', label: 'Eyebrow', render: (props) => <RichTextField {...props} variant="eyebrow" /> },
    heading: { type: 'custom', label: 'Heading', render: (props) => <RichTextField {...props} variant="heading" /> },
    headingLevel: { type: 'radio', label: 'Heading role', options: [{ label: 'Page title (H1)', value: 'h1' }, { label: 'Section title (H2)', value: 'h2' }] },
    introOnly: { type: 'radio', label: 'Display', options: [{ label: 'Introduction and steps', value: false }, { label: 'Introduction only', value: true }] },
    body: { type: 'custom', label: 'Introduction', render: (props) => <RichTextField {...props} /> },
    illustration: { type: 'radio', label: 'Illustration', options: [{ label: 'None', value: 'none' }, { label: 'Goal-led workflow', value: 'workflow' }] },
    principleKicker: { type: 'custom', label: 'Method label', render: (props) => <RichTextField {...props} variant="eyebrow" /> },
    principleLead: { type: 'custom', label: 'Method lead-in (before the eight pillars)', render: (props) => <RichTextField {...props} /> },
    principleBody: { type: 'custom', label: 'Method explanation (after the eight pillars)', render: (props) => <RichTextField {...props} /> },
    secondStepNote: { type: 'custom', label: 'Note under initial assessment', render: (props) => <RichTextField {...props} /> },
    closeHeading: { type: 'custom', label: 'Closing heading', render: (props) => <RichTextField {...props} variant="heading" /> },
    closeBody: { type: 'custom', label: 'Closing body', render: (props) => <RichTextField {...props} /> },
  },
  defaultProps: {
    eyebrow: 'DX Consultancy',
    heading: 'Most companies use AI one task at a time.',
    headingLevel: 'h1',
    body: 'One tool here, one assistant there. Each brings some value, but none of them is tied to the rest of the business. We start with the whole business, then plan where technology and AI fit, step by step.',
    illustration: 'none',
    principleKicker: 'The Greatstone method',
    principleLead: 'We start from your business goals, not from the technology. Every engagement looks at the whole business across eight pillars:',
    principleBody: 'Technology earns its place only where it helps you achieve those goals. Twenty years of developer tools and consultancy sit behind that judgement, and each step below builds on the one before it.',
    secondStepNote: '',
    closeHeading: 'Start with a conversation.',
    closeBody: 'The first two steps are free. You will know where you stand before you commit to anything.',
  },
  render: (props) => <DxConsultancyMethod {...props} />,
};

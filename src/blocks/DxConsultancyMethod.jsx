import { RichTextField } from '../cms/RichTextField.jsx';
import EditableText from './EditableText.jsx';
import { DxHeroWorkflow, css as workflowCss } from './DxHeroWorkflow.jsx';
import { DxHeroEcosystem, css as ecosystemCss } from './DxHeroEcosystem.jsx';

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
// The eight pillars of the Greatstone Method, each with Prism's v2 icon (GRE-6553: 24 grid, 1.5 stroke, one accent
// shape per icon at 20% tint). The name is always visible text, so the meaning never depends on hover; the icon is
// decoration.
const TINT = { fill: 'currentColor', fillOpacity: '.2' };
export const PILLARS = [
  ['People', <><circle cx="9" cy="8" r="3.5" {...TINT} /><path d="M2.75 20a6.25 6.25 0 0 1 12.5 0" /><path d="M15.25 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M17.75 14.1A6.25 6.25 0 0 1 21.25 20" /></>],
  ['Communication', <><path d="M12 3.75c4.7 0 8.5 3.25 8.5 7.25s-3.8 7.25-8.5 7.25c-1 0-1.95-.14-2.85-.4L4.25 19.75l1.4-3.75C4.3 14.7 3.5 12.95 3.5 11c0-4 3.8-7.25 8.5-7.25z" {...TINT} /><circle cx="8.25" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="15.75" cy="11" r="1" fill="currentColor" stroke="none" /></>],
  ['Innovation', <><path d="M10 4l1.55 4.6a3 3 0 0 0 1.85 1.85L18 12l-4.6 1.55a3 3 0 0 0-1.85 1.85L10 20l-1.55-4.6a3 3 0 0 0-1.85-1.85L2 12l4.6-1.55a3 3 0 0 0 1.85-1.85z" {...TINT} /><path d="M18.5 2.75v4.5M16.25 5h4.5" /><path d="M19.5 17.5v3M18 19h3" /></>],
  ['Data', <><ellipse cx="12" cy="6" rx="7.5" ry="2.75" {...TINT} /><path d="M4.5 6v12c0 1.52 3.36 2.75 7.5 2.75s7.5-1.23 7.5-2.75V6" /><path d="M4.5 12c0 1.52 3.36 2.75 7.5 2.75s7.5-1.23 7.5-2.75" /></>],
  ['Customer', <><circle cx="12" cy="12" r="9.25" /><circle cx="12" cy="9.75" r="3.25" {...TINT} /><path d="M6.4 18.6a6.75 6.75 0 0 1 11.2 0" /></>],
  ['Competition', <><path d="M9 20.5V12h6v8.5" {...TINT} /><path d="M3.5 20.5V15.5H9M15 14h5.5v6.5M2.75 20.5h18.5" /><path d="M12.00 3.20L12.76 5.15L14.85 5.27L13.24 6.60L13.76 8.63L12.00 7.50L10.24 8.63L10.76 6.60L9.15 5.27L11.24 5.15z" fill="currentColor" strokeWidth="1" /></>],
  ['Technology', <><rect x="5.5" y="5.5" width="13" height="13" rx="2.75" /><rect x="9" y="9" width="6" height="6" rx="1.25" {...TINT} /><path d="M9.5 2.5v3M14.5 2.5v3M9.5 18.5v3M14.5 18.5v3M2.5 9.5h3M2.5 14.5h3M18.5 9.5h3M18.5 14.5h3" /></>],
  ['Value', <><path d="M6.5 4h11L21 9H3z" {...TINT} /><path d="M6.5 4h11L21 9l-9 11L3 9z" /><path d="M3 9h18M9.5 4 8 9l4 11 4-11-1.5-5" /></>],
];

export function DxConsultancyMethod({ id, puck, eyebrow, heading, headingLevel = 'h1', body, illustration = 'none', principleKicker, principleLead, principleBody, firstStepNote, secondStepNote, closeHeading, closeBody, introOnly = false }) {
  const editing = !!puck?.isEditing;
  const introHeading = headingLevel === 'h2' ? 'h2' : 'h1';
  const StepHeading = headingLevel === 'h2' ? 'h3' : 'h2';
  return <section id="consultancy-method" className="b-dx-method gs-rhythm">
    <div className="wrap">
      <div className={`b-dx-method-top${illustration === 'workflow' || illustration === 'ecosystem' ? ' has-workflow' : ''}${illustration === 'ecosystem' ? ' has-ecosystem' : ''}`}>
        <header className="b-dx-method-intro">
          <EditableText editing={editing} id={id} field="eyebrow" value={eyebrow} as="p" className="kicker" singleLine />
          <EditableText editing={editing} id={id} field="heading" value={heading} as={introHeading} className="h1" singleLine />
          <EditableText editing={editing} id={id} field="body" value={body} as="p" className="muted" />
        </header>
        {illustration === 'workflow' ? <DxHeroWorkflow still={editing} /> : null}
        {illustration === 'ecosystem' ? <DxHeroEcosystem still={editing} /> : null}
      </div>
      {!introOnly && <>{principleLead ? <div className="b-dx-method-principle">
        <EditableText editing={editing} id={id} field="principleKicker" value={principleKicker} as="p" className="kicker" singleLine />
        <EditableText editing={editing} id={id} field="principleLead" value={principleLead} as="p" />
        <ul className="b-dx-method-pillars" aria-label="The eight pillars">
          {PILLARS.map(([name, icon]) => <li key={name}><span aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false">{icon}</svg></span>{name}</li>)}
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
          <div><div className="b-dx-method-title"><StepHeading>{step.name}</StepHeading>{step.tag ? <span>{step.tag}</span> : null}</div><p>{step.text}</p>{index === 0 && firstStepNote ? <EditableText editing={editing} id={id} field="firstStepNote" value={firstStepNote} as="p" className="b-dx-method-note" /> : null}{index === 1 && secondStepNote ? <EditableText editing={editing} id={id} field="secondStepNote" value={secondStepNote} as="p" className="b-dx-method-note" /> : null}</div>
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

export const css = workflowCss + ecosystemCss + `
.b-dx-method{padding:clamp(80px,10vw,144px) 0 72px;color:var(--gs-text);scroll-margin-top:90px}
.b-dx-method-intro{max-width:860px;margin-bottom:clamp(48px,7vw,88px)}
.b-dx-method-top.has-workflow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,560px);gap:48px;align-items:center;margin-bottom:clamp(48px,7vw,88px)}
.b-dx-method-top.has-workflow .b-dx-method-intro{margin-bottom:0}
.b-dx-method-top.has-ecosystem{grid-template-columns:minmax(0,1fr) minmax(0,660px);gap:40px}
.b-dx-method-top.has-ecosystem:has(.dxe-compare){grid-template-columns:minmax(0,1fr);gap:48px}
.b-dx-method-top.has-workflow .b-dx-method-intro p:last-child{max-width:46ch}
.b-dx-method-principle{max-width:none;margin:0 0 clamp(40px,6vw,72px);padding:clamp(22px,3vw,32px);background:var(--gs-card);border:1px solid var(--gs-border);border-radius:16px}
.b-dx-method-principle .kicker{margin:0 0 12px}
.b-dx-method-principle p{margin:0;max-width:70ch;font-size:clamp(1rem,1.5vw,1.12rem);line-height:1.7;color:var(--gs-text)}
.b-dx-method-pillars{list-style:none;padding:0;margin:28px 0;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:12px}
.b-dx-method-pillars li{position:relative;display:flex;flex-direction:column;align-items:center;gap:14px;padding:24px 4px 20px;min-width:0;background:linear-gradient(180deg,rgba(255,255,255,.05),rgba(255,255,255,.015));border:1px solid rgba(255,255,255,.08);border-radius:20px;font-size:.875rem;letter-spacing:-.005em;font-weight:700;line-height:1.25;color:var(--gs-text);text-align:center}
.b-dx-method-pillars li::before{content:"";position:absolute;left:22%;right:22%;top:-1px;height:1px;background:linear-gradient(90deg,transparent,rgba(200,255,0,.55),transparent)}
.b-dx-method-pillars span{flex:none;display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:radial-gradient(circle at 50% 35%,rgba(200,255,0,.16),rgba(200,255,0,.04) 70%);box-shadow:inset 0 0 0 1px rgba(200,255,0,.22);color:var(--gs-accent)}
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
@media(max-width:1080px){.b-dx-method-top.has-workflow{grid-template-columns:minmax(0,1fr);gap:40px}.b-dx-method-top.has-workflow .dxh,.b-dx-method-top.has-workflow .dxe{justify-self:start}.b-dx-method-pillars{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:600px){.b-dx-method-principle{padding:20px 16px}.b-dx-method-pillars{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.b-dx-method-pillars li{flex-direction:row;justify-content:flex-start;gap:8px;padding:8px 6px 8px 8px;border-radius:16px;font-size:.76rem;letter-spacing:-.015em;text-align:left}.b-dx-method-pillars li::before{left:12px;right:auto;width:44px}.b-dx-method-pillars span{width:30px;height:30px}.b-dx-method-pillars svg{width:18px;height:18px}}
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
    illustration: { type: 'radio', label: 'Illustration', options: [{ label: 'None', value: 'none' }, { label: 'Goal-led workflow', value: 'workflow' }, { label: 'Tools into one ecosystem', value: 'ecosystem' }] },
    principleKicker: { type: 'custom', label: 'Method label', render: (props) => <RichTextField {...props} variant="eyebrow" /> },
    principleLead: { type: 'custom', label: 'Method lead-in (before the eight pillars)', render: (props) => <RichTextField {...props} /> },
    principleBody: { type: 'custom', label: 'Method explanation (after the eight pillars)', render: (props) => <RichTextField {...props} /> },
    firstStepNote: { type: 'custom', label: 'Note under executive discovery', render: (props) => <RichTextField {...props} /> },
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
    firstStepNote: '',
    secondStepNote: '',
    closeHeading: 'Start with a conversation.',
    closeBody: 'The first two steps are free. You will know where you stand before you commit to anything.',
  },
  render: (props) => <DxConsultancyMethod {...props} />,
};

'use client';

import { createContext, Fragment, lazy, Suspense, useContext, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';

import * as TwoDoors from '../src/blocks/TwoDoors.jsx';
import * as TwoDoorsStory from '../src/blocks/TwoDoorsStory.jsx';
import * as TwoDoorsProof from '../src/blocks/TwoDoorsProof.jsx';
import * as TwoDoorsTools from '../src/blocks/TwoDoorsTools.jsx';
import * as TwoDoorsClose from '../src/blocks/TwoDoorsClose.jsx';
import * as TwoDoorsBottom from '../src/blocks/TwoDoorsBottom.jsx';
import * as TwoDoorsInsights from '../src/blocks/TwoDoorsInsights.jsx';
import * as DevTools from '../src/blocks/DevTools.jsx';
import * as Hero from '../src/blocks/Hero.jsx';
import * as Prose from '../src/blocks/Prose.jsx';
import * as Panels from '../src/blocks/Panels.jsx';
import * as ServiceCatalog from '../src/blocks/ServiceCatalog.jsx';
import * as TransformationServices from '../src/blocks/TransformationServices.jsx';
import * as DxConsultancyMethod from '../src/blocks/DxConsultancyMethod.jsx';
import * as Invite from '../src/blocks/Invite.jsx';
import * as Steps from '../src/blocks/Steps.jsx';
import * as FeatureGrid from '../src/blocks/FeatureGrid.jsx';
import * as Faq from '../src/blocks/Faq.jsx';
import * as PillarCards from '../src/blocks/PillarCards.jsx';
import * as MaturityModel from '../src/blocks/MaturityModel.jsx';
import * as Chapter from '../src/blocks/Chapter.jsx';
import * as Team from '../src/blocks/Team.jsx';
import * as LogoWall from '../src/blocks/LogoWall.jsx';
import * as IntelBand from '../src/blocks/IntelBand.jsx';
import * as MaturityMap from '../src/blocks/MaturityMap.jsx';
import * as Ladder from '../src/blocks/Ladder.jsx';
import * as MethodTieIn from '../src/blocks/MethodTieIn.jsx';
import * as IndustryPicker from '../src/blocks/IndustryPicker.jsx';
import * as BookDeepDive from '../src/blocks/BookDeepDive.jsx';
import * as AiBaselineSurvey from '../src/blocks/AiBaselineSurvey.jsx';
import * as AiCostCalculator from '../src/blocks/AiCostCalculator.jsx';
import * as MotionBand from '../src/blocks/MotionBand.jsx';
import { ContainedMotion, css as containedMotionCss } from '../src/blocks/ContainedMotion.jsx';
import { sectionClass } from '../src/lib/block-style.mjs';
import { SECTION_FIELD, SECTION_DEFAULT } from '../src/cms/style-field.jsx';
import { bindFormBlock } from '../next-proof/form-bindings.mjs';
import { withReleaseServices } from '../next-proof/service-pages.mjs';
import { publicLinkProps } from '../next-proof/public-links.mjs';
import { motionField, MOTION_BY_BLOCK, resolveMotion, resolveMotionFields } from '../next-proof/motion-contract.mjs';
import { createMotionCoordinator } from '../next-proof/motion-runtime.mjs';
import { pageSceneBackground } from '../next-proof/page-scene.mjs';

const modules = { TwoDoors, TwoDoorsStory, TwoDoorsProof, TwoDoorsTools, TwoDoorsInsights, TwoDoorsClose, TwoDoorsBottom, DevTools, Hero, MotionBand, Prose, Panels, ServiceCatalog, TransformationServices, DxConsultancyMethod, Invite, Steps, FeatureGrid, Faq, PillarCards, MaturityModel, Chapter, Team, LogoWall, IntelBand, MaturityMap, Ladder, MethodTieIn, IndustryPicker, BookDeepDive, AiBaselineSurvey, AiCostCalculator };
export const proofBlockCss = Object.values(modules).map((module) => module.css || '').join('\n') + containedMotionCss;
const InsertAfter = lazy(() => import('./editor/InsertAfter.jsx'));
// Editor only: the 3D background field reads Puck's state, so a static import put the whole editor in every public page.
const PageSceneField = lazy(() => import('./editor/PageSceneField.jsx'));
const Stage = dynamic(() => import('../src/Stage.jsx'), { ssr: false });
export const PreviewContext = createContext(false);
function PageScene({ value }) {
  const background = pageSceneBackground(value);
  return background ? <Stage background={background} motionMode={value.motion} /> : null;
}
let motionCoordinator;
let motionUsers = 0;
function BlockAnchor({ props, puck, type }) {
  const preview = useContext(PreviewContext);
  const node = useRef(null);
  const [mode, setMode] = useState('still');
  const motion = resolveMotion(type, props);
  useEffect(() => {
    if (!motion || motion.effect === 'none' || !node.current) return undefined;
    motionCoordinator ||= createMotionCoordinator();
    motionUsers++;
    const unregister = motionCoordinator.register(node.current, motion.intensity, setMode);
    return () => { unregister(); if (--motionUsers === 0) { motionCoordinator.destroy(); motionCoordinator = undefined; } };
  }, [motion?.effect, motion?.intensity]);
  return <div ref={node} id={'gs-blk-' + props.id} className={('gs-blk ' + sectionClass(props._section) + (preview ? ' gs-preview-block' : '')).trim()} data-motion-effect={motion?.effect || undefined} data-motion-intensity={motion?.intensity || undefined} data-motion-mode={motion ? mode : undefined} data-motion-block={type} data-divider={props.divider === 'glow' ? 'glow' : undefined} data-gs-block-id={props.id} data-gs-block-type={type}>{preview && <button type="button" className="gs-preview-pick" aria-label={`Select ${type} block`}>Select block</button>}{motion?.effect?.startsWith('bg.') ? <ContainedMotion effect={motion.effect} intensity={motion.intensity} mode={mode} speed={motion.speed} colour={motion.colour} /> : null}{puck.render(motion ? { ...props, motionRuntime: mode } : props)}{puck.isEditing && <Suspense fallback={null}><InsertAfter id={props.id} /></Suspense>}</div>;
}
const withAnchor = (puck, type) => ({
  ...puck,
  fields: { ...Object.fromEntries(Object.entries(puck.fields).filter(([key]) => !(type === 'Hero' && key === 'stone'))), ...(!type.startsWith('TwoDoors') ? { _section: SECTION_FIELD } : {}), ...motionField(type), ...(['Hero', 'DevTools', 'AiBaselineSurvey'].includes(type) ? { divider: { type: 'radio', label: 'Divider', options: [{ label: 'None', value: 'none' }, { label: 'Glow', value: 'glow' }] } } : {}) },
  resolveFields: MOTION_BY_BLOCK[type] ? (data, { fields }) => resolveMotionFields(type, data, fields) : puck.resolveFields,
  defaultProps: { ...puck.defaultProps, ...(!type.startsWith('TwoDoors') ? { _section: SECTION_DEFAULT } : {}), ...(MOTION_BY_BLOCK[type] ? { motion: MOTION_BY_BLOCK[type].default } : {}), ...(['Hero', 'DevTools', 'AiBaselineSurvey'].includes(type) ? { divider: 'none' } : {}) },
  render: (props) => <BlockAnchor props={props} puck={puck} type={type} />,
});

export const proofConfig = {
  root: {
    label: 'Page settings',
    fields: {
      title: { type: 'text', label: 'Page title' },
      pageScene: { type: 'custom', label: '3D background', render: (props) => <Suspense fallback={null}><PageSceneField {...props} /></Suspense> },
    },
    defaultProps: { pageScene: { surface: 'plain', preset: 'stone', motion: 'animate' } },
    render: ({ children, pageScene }) => <><PageScene value={pageScene} /><div className="gs-proof-content">{children}</div></>,
  },
  components: Object.fromEntries(Object.entries(modules).map(([name, module]) => [name, withAnchor(module.puck, name)])),
  categories: { page: { title: 'Page', components: Object.keys(modules) } },
};

const publicPuck = { isEditing: false, publicSite: true, renderDropZone: () => null, dragRef: null };
// GRE-3776: an island in a schema 2 HTML page renders one registered block with its default props,
// configured only by the props the island registry allowed (next-proof/islands.mjs).
export function IslandBlock({ type, props, pageSlug, forms, pagePaths }) {
  const component = proofConfig.components[type];
  if (!component) throw new Error(`Unsupported island block: ${type}`);
  const block = { type, props: { ...component.defaultProps, ...props } };
  return <><style>{modules[type].css || ''}</style>{component.render({ ...publicLinkProps(bindFormBlock(pageSlug, block, forms), pagePaths), puck: publicPuck })}</>;
}
function PublishedBriefings({ briefings }) {
  return <section className="proof-briefings" aria-labelledby="proof-briefings-heading"><div className="wrap">
    <h2 id="proof-briefings-heading">Published briefings</h2>
    <div className="proof-briefings-grid">{briefings.map((briefing) => <article className="proof-briefing" key={briefing.id}>
      <a href={briefing.path}>
        <h3>{briefing.title}</h3>
        {briefing.description && <p>{briefing.description}</p>}
        <span aria-hidden="true">Read briefing →</span>
      </a>
    </article>)}</div>
  </div></section>;
}
export function ProofBlocks({ data, pageSlug, pagePaths, forms, services = null, briefings = [] }) {
  const beforeInvite = briefings.length ? data.content.findIndex((item) => item.type === 'Invite') : -1;
  return <><style>{proofBlockCss}</style><PageScene value={data.root?.props?.pageScene} /><div className="gs-proof-content">{data.content.map((item, index) => {
    const component = proofConfig.components[item.type];
    if (!component) throw new Error(`Unsupported published block: ${item.type}`);
    return <Fragment key={item.props.id}>{index === beforeInvite && <PublishedBriefings briefings={briefings} />}
      <div>{component.render({ ...withReleaseServices(item.type, pagePaths ? publicLinkProps(bindFormBlock(pageSlug, item, forms), pagePaths) : bindFormBlock(pageSlug, item, forms), services), puck: publicPuck })}</div>
    </Fragment>;
  })}{briefings.length > 0 && beforeInvite === -1 && <PublishedBriefings briefings={briefings} />}</div></>;
}

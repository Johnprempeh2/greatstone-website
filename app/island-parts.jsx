'use client';

// Speed (3 Dec 2026): the islands with heavy renderers (3D stone, consultancy hero, time-on-page chip, background
// animation), split out of islands.jsx so a page that shows none of them never downloads them. app/lazy-client.jsx
// loads this file only where a page places one.
import { useEffect, useRef, useState } from 'react';
import { islandCss } from './islands.jsx';
import { StoneSymbol, css as heroCss } from '../src/blocks/Hero.jsx';
import { DxHeroEcosystem, css as dxHeroCss } from '../src/blocks/DxHeroEcosystem.jsx';
import { ContainedMotion, css as containedMotionCss } from '../src/blocks/ContainedMotion.jsx';
import { TimeCostChip, css as timeCounterCss } from '../src/blocks/TimeCounter.jsx';
import { createMotionCoordinator } from '../next-proof/motion-runtime.mjs';

// The 3D stone. The still paints first, phones included; Hero's StoneSymbol loads the renderer on capable
// desktops only, and never with reduced motion or Save-Data.
export function StoneIsland({ size = 'hero' }) {
  return <><style>{heroCss + islandCss}</style>
    <span className={`gs-island-stone gs-island-stone--${size}`}><StoneSymbol kind={size === 'accent' ? 'accent' : 'hero'} /></span></>;
}

// GRE-6664: the /consultancy hero. The page's own CSS lays it beside the intro, as the DxConsultancyMethod block does.
export function DxHeroIsland() {
  return <><style>{dxHeroCss}</style><DxHeroEcosystem /></>;
}

// GRE-6737: the booking page's live time-on-page chip, from the TimeCounter block. The page HTML holds the words around it.
export function TimeCostIsland({ clockLabel = 'on this page' }) {
  return <><style>{timeCounterCss}</style><TimeCostChip reveal={false} label={<span className="b-tc-label">{clockLabel}</span>} /></>;
}

// A decorative background animation in its own box. The shared motion coordinator decides still or
// animate (visible winner, reduced motion, phones, Save-Data), as it does for blocks.
let motionCoordinator;
let motionUsers = 0;
export function AnimationIsland({ effect = 'haze', intensity = 'subtle', speed = 'slow', colour = 'emerald' }) {
  const node = useRef(null);
  const [mode, setMode] = useState('still');
  useEffect(() => {
    if (!node.current) return undefined;
    motionCoordinator ||= createMotionCoordinator();
    motionUsers++;
    const unregister = motionCoordinator.register(node.current, intensity, setMode);
    return () => { unregister(); if (--motionUsers === 0) { motionCoordinator.destroy(); motionCoordinator = undefined; } };
  }, [intensity]);
  return <><style>{containedMotionCss + islandCss}</style>
    <div ref={node} className="gs-island-animation" aria-hidden="true">
      <ContainedMotion effect={`bg.${effect}`} intensity={intensity} mode={mode} speed={speed} colour={colour} />
    </div></>;
}

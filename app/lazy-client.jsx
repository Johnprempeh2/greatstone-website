'use client';

// Speed (3 Dec 2026): a server component that imports a client component puts that component, and all it imports,
// in the first load of every page on the route, rendered or not. These wrappers split each heavy client part into its
// own chunk, which the browser fetches only on a page that renders it. They still render on the server (ssr stays on),
// so the HTML and layout are unchanged; Next preloads the chunk of every part a page shows.
import dynamic from 'next/dynamic';

export const ProofBlocks = dynamic(() => import('./ProofBlocks.jsx').then((m) => m.ProofBlocks));
export const IslandBlock = dynamic(() => import('./ProofBlocks.jsx').then((m) => m.IslandBlock));
export const SiteHeader = dynamic(() => import('./SiteShell.jsx').then((m) => m.SiteHeader));
export const SiteFooter = dynamic(() => import('./SiteShell.jsx').then((m) => m.SiteFooter));
export const IntelDashboard = dynamic(() => import('./IntelDashboard.jsx'));
export const QuoteIsland = dynamic(() => import('./islands.jsx').then((m) => m.QuoteIsland));
export const ServiceBasketIsland = dynamic(() => import('./islands.jsx').then((m) => m.ServiceBasketIsland));
export const AccountEntry = dynamic(() => import('./islands.jsx').then((m) => m.AccountEntry));
export const SiteSearch = dynamic(() => import('./islands.jsx').then((m) => m.SiteSearch));
export const StoneIsland = dynamic(() => import('./island-parts.jsx').then((m) => m.StoneIsland));
export const DxHeroIsland = dynamic(() => import('./island-parts.jsx').then((m) => m.DxHeroIsland));
export const TimeCostIsland = dynamic(() => import('./island-parts.jsx').then((m) => m.TimeCostIsland));
export const TideBackdropIsland = dynamic(() => import('./islands.jsx').then((m) => m.TideBackdropIsland));
export const AnimationIsland = dynamic(() => import('./island-parts.jsx').then((m) => m.AnimationIsland));

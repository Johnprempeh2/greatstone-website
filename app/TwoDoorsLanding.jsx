// GRE-3778: the frozen landing (Two Doors doors and hero, v15). John froze its layout, images, motion and
// styling; its words are his to change from GSAM's Website module (8 Nov, next-proof/landing-copy.mjs).
// GRE-6331: its case-study section shows the release's verified case studies (from the Case Studies page) or,
// until there are any, the marked placeholders.
// John, 6 Dec: an Insights section before the closing block points to AI Market Intelligence, from the same
// public snapshot as that page (next-proof/landing-insights.mjs); only its few fields reach the browser.
import { ProofBlocks } from './lazy-client.jsx';
import { landingData } from '../next-proof/landing-copy.mjs';
import { verifiedCaseStudies } from '../next-proof/case-studies.mjs';
import { withInsightsTeaser } from '../next-proof/landing-insights.mjs';
import intelligence from '../next-proof/data/intelligence-snapshot.json';

export default function TwoDoorsLanding({ forms, pagePaths, copy, release, markFields = false }) {
  const cases = release ? verifiedCaseStudies(release) : [];
  return <ProofBlocks data={withInsightsTeaser(landingData(copy, markFields, cases), intelligence)} pageSlug="home" pagePaths={pagePaths} forms={forms} />;
}

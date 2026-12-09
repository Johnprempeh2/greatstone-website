import baked from '../../next-proof/data/release.json';
import { activeRelease } from '../release-source.js';
import { supportedReleaseSchemas } from '../../next-proof/release-reader.mjs';
import { releaseNumber, releaseReport } from '../release-observation.mjs';
import { revalidatePath } from 'next/cache';
import { stagingRefreshAllowed } from '../staging-refresh.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  const active = await activeRelease();
  return Response.json(releaseReport(active, baked.release.engine, supportedReleaseSchemas),
    { headers: { 'Cache-Control': 'no-store', 'x-gsam-release': String(releaseNumber(active.release)) } });
}

// Staging on the PC: drop every cached page after new content lands in the release folder (see staging-refresh.mjs).
export async function POST(request) {
  if (!stagingRefreshAllowed(process.env, request.headers.get('x-gsam-staging-key'))) return new Response(null, { status: 404 });
  revalidatePath('/', 'layout');
  return Response.json({ refreshed: true }, { headers: { 'Cache-Control': 'no-store' } });
}

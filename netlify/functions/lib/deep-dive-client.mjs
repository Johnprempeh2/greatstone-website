// Shared Deep Dive projection. The website stores a whole snapshot per GSAM tenant (v1) or per website
// organisation, customers.id (v2, with the GSAM engagement stage); customer access is resolved only from the
// verified session inside an RLS transaction.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const itemId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200;
const plain = (value) => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 2000) => typeof value === 'string' && value.length <= max;
const iso = (value) => text(value, 40) && !Number.isNaN(Date.parse(value));

export function validateSnapshot(tenantId, body) {
  if (!UUID.test(tenantId) || !plain(body) || body.schema !== 'gs-deep-dive-sync-v1' || body.tenantId !== tenantId ||
      !text(body.tenantName, 300)) {
    throw new TypeError('Invalid Deep Dive snapshot');
  }
  return validateShared(body);
}

export const STAGE_KINDS = ['working', 'review', 'done', 'cancelled'];
const stageValid = (stage) => plain(stage) && text(stage.stageId, 200) && stage.stageId.length > 0 &&
  text(stage.key, 200) && text(stage.name, 200) && stage.name.trim().length > 0 &&
  STAGE_KINDS.includes(stage.kind) && iso(stage.updatedAt);

// v2 (site contract v3): the stage is set exactly when GSAM found one case; otherwise the reason is set and
// there is no tenant. The site never works a stage out of documents, files or interview progress.
export function validateOrgSnapshot(organisationId, body) {
  if (!UUID.test(organisationId) || !plain(body) || body.schema !== 'gs-deep-dive-sync-v2' ||
      body.organisationId !== organisationId ||
      !['findings', 'opportunities', 'kpis'].every((key) => Array.isArray(body[key]))) {
    throw new TypeError('Invalid Deep Dive snapshot');
  }
  const staged = body.engagementStage !== null && stageValid(body.engagementStage) &&
    body.engagementStageMissing === null && UUID.test(body.tenantId) && text(body.tenantName, 300);
  const unstaged = body.engagementStage === null && ['no_case', 'ambiguous_case'].includes(body.engagementStageMissing) &&
    body.tenantId === null && (body.tenantName === null || text(body.tenantName, 300));
  if (!staged && !unstaged) throw new TypeError('Invalid engagement stage');
  return validateShared(body);
}

function validateShared(body) {
  if (!iso(body.generatedAt) ||
      !['items', 'files', 'documentRequests', 'deliverables'].every((key) => Array.isArray(body[key]) && body[key].length <= 1000)) {
    throw new TypeError('Invalid Deep Dive snapshot');
  }
  const ids = new Set();
  for (const item of body.items) {
    if (!plain(item) || 'visibility' in item || !itemId(item.id) || ids.has(item.id) ||
        !['deep_dive', 'deep_dive_stream', 'agent_team_blueprint'].includes(item.type) ||
        !text(item.title, 500) || !text(item.status, 100) || !plain(item.fields) || !iso(item.updatedAt)) {
      throw new TypeError('Invalid Shared item');
    }
    ids.add(item.id);
  }
  for (const item of body.items) if (item.parentId !== null && !ids.has(item.parentId)) throw new TypeError('Invalid parent');
  for (const file of body.files) if (!plain(file) || !itemId(file.id) || !ids.has(file.itemId) ||
      !text(file.title, 500) || !['held', 'missing'].includes(file.status)) throw new TypeError('Invalid Shared file');
  for (const request of body.documentRequests) if (!plain(request) || !itemId(request.id) ||
      !text(request.title, 500) || !Array.isArray(request.itemIds) || !request.itemIds.length ||
      !request.itemIds.every((id) => ids.has(id)) || !['open', 'received'].includes(request.status)) {
    throw new TypeError('Invalid Shared request');
  }
  for (const deliverable of body.deliverables) if (!plain(deliverable) || !itemId(deliverable.id) ||
      !text(deliverable.title, 500) || !['published', 'accepted'].includes(deliverable.status) || !iso(deliverable.publishedAt)) {
    throw new TypeError('Invalid published deliverable');
  }
  const arrays = ['findings', 'opportunities', 'kpis'];
  for (const key of arrays) if (body[key] !== undefined && (!Array.isArray(body[key]) || body[key].length > 1000)) {
    throw new TypeError('Invalid Shared ' + key);
  }
  const findings = body.findings || [];
  const opportunities = body.opportunities || [];
  const kpis = body.kpis || [];
  const unique = (rows) => rows.every((row, index) => text(row?.id, 100) && row.id.length > 0 &&
    rows.findIndex((other) => other?.id === row.id) === index);
  if (![findings, opportunities, kpis].every(unique)) throw new TypeError('Duplicate Shared id');
  const findingIds = new Set(findings.map((row) => row.id));
  const opportunityIds = new Set(opportunities.map((row) => row.id));
  for (const finding of findings) if (!plain(finding) || 'visibility' in finding ||
      (finding.streamItemId !== null && !ids.has(finding.streamItemId)) ||
      !text(finding.statement) || !['proposed', 'validated', 'rejected', 'superseded'].includes(finding.status) ||
      !Number.isSafeInteger(finding.evidenceCount) || finding.evidenceCount < 0 ||
      (finding.supersedesId !== null && !findingIds.has(finding.supersedesId)) || !iso(finding.updatedAt)) {
    throw new TypeError('Invalid Shared finding');
  }
  for (const opportunity of opportunities) if (!plain(opportunity) || 'visibility' in opportunity || !text(opportunity.ref, 100) ||
      !text(opportunity.title, 500) || !text(opportunity.statement) || !text(opportunity.desiredOutcome) ||
      !['draft', 'refined', 'validated'].includes(opportunity.status) ||
      !Array.isArray(opportunity.findingIds) || !opportunity.findingIds.every((id) => findingIds.has(id)) ||
      !Array.isArray(opportunity.streamItemIds) || !opportunity.streamItemIds.every((id) => ids.has(id)) ||
      !iso(opportunity.updatedAt)) throw new TypeError('Invalid Shared opportunity');
  for (const kpi of kpis) if (!plain(kpi) || 'visibility' in kpi || !text(kpi.title, 500) || !text(kpi.definition) ||
      !['company', 'division', 'department', 'team', 'individual'].includes(kpi.scope) ||
      !text(kpi.unit, 100) || !['up', 'down', 'steady'].includes(kpi.direction) ||
      !Number.isFinite(kpi.baseline) || !text(kpi.baselinePeriod, 100) || !Number.isFinite(kpi.target) ||
      !Array.isArray(kpi.opportunityIds) || !kpi.opportunityIds.every((id) => opportunityIds.has(id)) ||
      !iso(kpi.updatedAt)) throw new TypeError('Invalid Shared KPI');
  return body;
}

const READ = `SELECT s.tenant_id,s.snapshot FROM deep_dive_snapshots s
  JOIN deep_dive_tenant_links l ON l.tenant_id=s.tenant_id AND l.org_id=s.org_id
  WHERE l.customer_id=app_customer_id() AND l.customer_id IS NOT NULL LIMIT 1`;

// A v2 organisation snapshot, once GSAM sends one, replaces the v1 tenant snapshot for that customer: it is
// the newer view, and an empty one (no case) must not fall back to an older tenant's requests.
const READ_ORG = `SELECT s.snapshot->>'tenantId' AS tenant_id,s.snapshot FROM deep_dive_org_snapshots s
  WHERE s.customer_id=app_customer_id() LIMIT 1`;
const LINKED = `SELECT 1 FROM deep_dive_tenant_links WHERE tenant_id=$1::uuid AND customer_id=app_customer_id()`;

async function readClient(client) {
  const { rows: [org] } = await client.query(READ_ORG, []);
  if (org) return org;
  const { rows } = await client.query(READ, []);
  return rows[0] || null;
}

export async function clientSnapshot(client) {
  return (await readClient(client))?.snapshot || null;
}

export async function answerForClient(client, requestId) {
  if (!UUID.test(requestId)) return null;
  const row = await readClient(client);
  if (!row?.tenant_id) return null;
  const request = row.snapshot.documentRequests.find((r) => r.id === requestId && r.status === 'open');
  if (!request) return null;
  // answers and collected files stay keyed by the linked GSAM tenant, as the call back needs it
  if (row.snapshot.schema !== 'gs-deep-dive-sync-v1' && !(await client.query(LINKED, [row.tenant_id])).rows.length) return null;
  return { tenantId: row.tenant_id, request };
}

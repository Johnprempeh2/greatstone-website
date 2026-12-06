// GSAM is the official admin for this site (John, 6 Dec 2026). Each old panel tab maps to its place in
// GSAM's Commerce page. The GSAM address is already public in the site's frame-ancestors header.
export const GSAM_URL = (import.meta.env?.VITE_GSAM_URL || 'https://gsam.tail83d26c.ts.net:3100').replace(/\/$/, '');

const SECTION = {
  offerings: 'offerings', pricing: 'pricing-rules', fx: 'currency', orders: 'orders', quotes: 'quotes',
  inquiries: 'enquiries', leads: 'enquiries', clients: 'customers', activation: 'vendors', bulk: 'imports',
};

export function gsamAdminUrl(tab) {
  return `${GSAM_URL}/commerce${SECTION[tab] ? '/' + SECTION[tab] : ''}`;
}

// ponytail: escape hatch while GSAM settles in; remove with the old panel once John is happy.
export function wantsLegacyAdmin(search = globalThis.location?.search ?? '') {
  return new URLSearchParams(search).has('legacy-admin');
}

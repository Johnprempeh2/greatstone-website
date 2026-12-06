// Shared by the public command palettes; editor-only search does not use it.
export function shopSearchAction(raw, navigate) {
  const query = raw.trim();
  if (!query) return null;
  return {
    id: 'search-shop',
    group: 'Software',
    label: 'Search the shop for “' + query + '”',
    run: () => navigate('/shop?' + new URLSearchParams({ q: query })),
  };
}

const FILTER_KEYS = ['q', 'vendor', 'platform', 'category', 'usecase', 'sort'];

export function shopHref(filters = {}, changes = {}) {
  const values = { ...filters, ...changes };
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) if (values[key]) params.set(key, values[key]);
  return params.size ? '/shop?' + params : '/shop';
}

// One typo in a vendor name is enough for a helpful suggestion, but not an automatic redirect.
export function suggestedVendor(query, vendors) {
  const name = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const input = name(query || '');
  if (input.length < 4 || input.length > 32) return null;
  const close = (target) => {
    if (input === target || Math.abs(input.length - target.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < input.length && j < target.length) {
      if (input[i] === target[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (input.length >= target.length) i++;
      if (target.length >= input.length) j++;
    }
    return edits + (input.length - i) + (target.length - j) === 1;
  };
  const matches = vendors.filter((vendor) => close(name(vendor.name)));
  return matches.length === 1 ? matches[0] : null;
}

// The test client's zero-send guard (GRE-7589). Addresses on a `.invalid` domain (RFC 2606, for example
// client-alpha-one@greatstone-test.invalid) can never receive mail, so every Resend send path drops them before it
// calls Resend. When no recipient is left, the send path returns SKIPPED_TEST_RECIPIENT instead of an error.

export const SKIPPED_TEST_RECIPIENT = 'skipped_test_recipient';

/** True when the address (plain, or "Name <address>") is on a domain ending in `.invalid`. */
export function isTestRecipient(address) {
  const text = String(address || '').trim();
  const bare = (text.match(/<([^<>]*)>\s*$/) || [null, text])[1].trim().toLowerCase();
  const at = bare.lastIndexOf('@');
  if (at < 0) return false;
  const domain = bare.slice(at + 1).replace(/\.+$/, '');
  return domain === 'invalid' || domain.endsWith('.invalid');
}

/** Takes a string or list of recipients and returns the real ones, in the same shape, or null when none is left. */
export function dropTestRecipients(to) {
  if (Array.isArray(to)) {
    const kept = to.filter((address) => !isTestRecipient(address));
    return kept.length ? kept : null;
  }
  return to && !isTestRecipient(to) ? to : null;
}

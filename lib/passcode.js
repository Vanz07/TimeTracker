// The optional 4-digit Screen Time passcode.
// Only a salted SHA-256 hash is stored, never the digits themselves.
//
// Be honest about what this is: a speed bump for self-control. Four digits are
// quick to brute-force, and anyone at the computer can remove the extension in
// chrome://extensions. It stops "just one more video" impulses, not a determined person.

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

export const isValidPasscode = (pin) => /^\d{4}$/.test(pin);

/** Returns { salt, hash }. Pass `salt` to re-hash for checking. */
export async function hashPasscode(pin, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${salt}:${pin}`));
  return { salt, hash: hex(digest) };
}

/** True if `pin` matches. With no passcode stored, everything is allowed. */
export async function verifyPasscode(pin, stored) {
  if (!stored) return true;
  if (!isValidPasscode(pin)) return false;
  const { hash } = await hashPasscode(pin, stored.salt);
  return hash === stored.hash;
}

// Small modal dialogs built on the HTML <dialog> element (not alert()/prompt(),
// which look out of place and block the whole page).
//
//   await askPasscode({ title })        -> "1234" or null (cancelled)
//   await requirePasscode(message)      -> pin string, "" when no passcode is set, or null
//   await createPasscode()              -> { salt, hash } or null
//   await askText({ title, placeholder }) -> string or null

import { el } from './ui.js';
import { getPasscode } from './storage.js';
import { verifyPasscode, hashPasscode, isValidPasscode } from './passcode.js';

function openDialog(build) {
  return new Promise((resolve) => {
    const dialog = el('dialog', { class: 'sheet' });
    const close = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(null); }); // Esc key
    dialog.append(...build(close));
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('input')?.focus();
  });
}

/** Four dots that fill in as you type, like the iPhone passcode screen. */
export function askPasscode({ title, message = '', error = '' }) {
  return openDialog((close) => {
    const dots = Array.from({ length: 4 }, () => el('span', { class: 'dot' }));
    const input = el('input', {
      class: 'pin-input', type: 'password', inputmode: 'numeric', maxlength: 4, autocomplete: 'off',
      'aria-label': 'Passcode',
      oninput: () => {
        input.value = input.value.replace(/\D/g, '').slice(0, 4);
        dots.forEach((d, i) => d.classList.toggle('on', i < input.value.length));
        if (input.value.length === 4) setTimeout(() => close(input.value), 120);
      },
    });
    return [
      el('h2', { text: title }),
      message ? el('p', { class: 'muted', text: message }) : null,
      el('label', { class: 'pin' }, input, el('div', { class: 'dots' }, dots)),
      el('p', { class: 'error', text: error }),
      el('div', { class: 'sheet-actions' }, el('button', { class: 'link', type: 'button', text: 'Cancel', onclick: () => close(null) })),
    ];
  });
}

/**
 * Ask for the passcode if one is set. Keeps asking after a wrong code.
 * Returns the pin ("" if no passcode is set), or null if cancelled.
 */
export async function requirePasscode(message) {
  const stored = await getPasscode();
  if (!stored) return '';
  let error = '';
  for (;;) {
    const pin = await askPasscode({ title: 'Enter Screen Time Passcode', message, error });
    if (pin == null) return null;
    if (await verifyPasscode(pin, stored)) return pin;
    error = 'Wrong passcode. Try again.';
  }
}

/** Ask for a new passcode twice. Returns { salt, hash } to store, or null. */
export async function createPasscode() {
  let error = '';
  for (;;) {
    const first = await askPasscode({ title: 'Set Screen Time Passcode', message: 'Choose 4 digits you’ll remember.', error });
    if (first == null) return null;
    const again = await askPasscode({ title: 'Re-enter Passcode' });
    if (again == null) return null;
    if (first === again && isValidPasscode(first)) return hashPasscode(first);
    error = 'The passcodes didn’t match. Try again.';
  }
}

export function askText({ title, message = '', placeholder = '', okLabel = 'OK', validate = () => '' }) {
  return openDialog((close) => {
    const error = el('p', { class: 'error' });
    const input = el('input', { class: 'text-input', type: 'text', placeholder, autocomplete: 'off', spellcheck: 'false' });
    const submit = () => {
      const problem = validate(input.value.trim());
      if (problem) { error.textContent = problem; return; }
      close(input.value.trim());
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    return [
      el('h2', { text: title }),
      message ? el('p', { class: 'muted', text: message }) : null,
      input,
      error,
      el('div', { class: 'sheet-actions' },
        el('button', { class: 'link', type: 'button', text: 'Cancel', onclick: () => close(null) }),
        el('button', { class: 'link strong', type: 'button', text: okLabel, onclick: submit })),
    ];
  });
}

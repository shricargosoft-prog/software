'use client';

import { useState } from 'react';

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const split = (text) => text.toLowerCase().split(/[\s,;]+/).filter(Boolean);

// Adds typed or pasted addresses to the list. bad = the ones that are not an email address.
export function addEmails(list, text) {
  const words = split(text);
  return { list: [...new Set([...list, ...words.filter((w) => EMAIL_RE.test(w))])], bad: words.filter((w) => !EMAIL_RE.test(w)) };
}

// Several email addresses in one box: type one and press Enter, comma or space; or paste many.
// draft = text not added yet; the page adds it too when Send is pressed.
export default function EmailInput({ id, value, draft, onChange, placeholder, suggestions = [] }) {
  const [error, setError] = useState('');

  function add(text) {
    const { list, bad } = addEmails(value, text);
    setError(bad.length ? `Not a valid email ID: ${bad.join(', ')}` : '');
    onChange(list, bad.join(' '));
  }

  return (
    <>
      <div className="email-box" onClick={(e) => e.target === e.currentTarget && document.getElementById(id)?.focus()}>
        {value.map((email) => (
          <span key={email} className="email-chip">
            {email}
            <button type="button" aria-label={`Remove ${email}`} onClick={() => onChange(value.filter((v) => v !== email), draft)}>×</button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          inputMode="email"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          list={suggestions.length ? `${id}-list` : undefined}
          placeholder={value.length ? 'Add another' : placeholder}
          value={draft}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setError('');
            // a comma or space ends an address; so does picking a suggestion
            if (/[\s,;]/.test(e.target.value) || suggestions.includes(e.target.value)) add(e.target.value);
            else onChange(value, e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // Enter adds the address, it never sends
              if (draft) add(draft);
            } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1), '');
          }}
          onBlur={() => draft && add(draft)}
        />
        {suggestions.length > 0 && (
          <datalist id={`${id}-list`}>{suggestions.filter((s) => !value.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
        )}
      </div>
      {error && <span className="field-error">{error}</span>}
    </>
  );
}

// Small text helpers for narrative lines.

/** "a hut", "an infirmary". */
export function an(word) {
  return (/^[aeiou]/i.test(word) ? 'an ' : 'a ') + word;
}

export function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

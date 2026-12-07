/** Escape a value for safe interpolation into HTML strings. */
export const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Strip characters that carry meaning in PostgREST filter syntax. */
export const sanitizeFilterTerm = (value: string): string =>
  value.replace(/[,()*%\\:."']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);

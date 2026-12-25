/**
 * Header values are Latin-1 only: a Hebrew name in a plain `filename=` makes
 * `Headers.set` throw. Send an ASCII name plus the real one in `filename*`.
 */
export function attachmentDisposition(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\%]/g, '').replace(/^_+/, '') || 'Resume';
  const encoded = encodeURIComponent(filename.replace(/[\ud800-\udfff]/gu, '')).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function filenameFromDisposition(header: string | null): string | null {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      // Fall through to the plain name.
    }
  }
  return header?.match(/filename="?([^";]+)"?/i)?.[1] ?? null;
}

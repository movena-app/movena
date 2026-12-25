/**
 * Reads a free-text metadata field from a provider response. Panels disagree
 * on the shape: most send a string, some send a list of strings or an empty
 * array, and a few send numbers or objects. Only text is kept: lists are
 * joined with commas, which is how the string form separates names.
 */
export function providerText(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return undefined;

  const parts = value
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : undefined;
}

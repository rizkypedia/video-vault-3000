export type Metadata = {
  title: string;
  writer?: string[];
  director?: string;
  year?: number;
  genres?: string[];
  length?: number;
  plot?: string;
  cast?: string[];
};

export function metadata(input: unknown, fallback: string): Metadata {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Metadata must be a JSON object');
  }
  const value = input as Record<string, unknown>;
  const result: Record<string, unknown> = { title: fallback };
  for (const key of ['title', 'writer', 'director', 'year', 'genres', 'length', 'plot', 'cast']) {
    const v = value[key];
    if (v === undefined) {
      continue;
    }
    const valid = ['writer', 'genres', 'cast'].includes(key)
      ? Array.isArray(v) && v.every((x) => typeof x === 'string')
      : ['year', 'length'].includes(key)
        ? Number.isInteger(v)
        : typeof v === 'string';
    if (!valid) {
      throw new Error(`Invalid metadata field: ${key}`);
    }
    result[key] = key === 'title' && !v ? fallback : v;
  }
  return result as Metadata;
}

export async function request<T = Record<string, unknown>>(
  route: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(
    '/api/' + route,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401) {
      window.dispatchEvent(new Event('expired'));
    }
    throw new Error(result.error || 'Request failed');
  }
  return result as T;
}

export async function subtitleFile(movieId: string): Promise<string | null> {
  const response = await fetch('/api/subtitles?id=' + encodeURIComponent(movieId));
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error((await response.json()).error);
  }
  return URL.createObjectURL(await response.blob());
}

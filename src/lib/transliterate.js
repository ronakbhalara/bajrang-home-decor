const cache = new Map();
const pending = new Map();

export const getCachedSuggestions = (word) => cache.get(word.toLowerCase());

// Resolves to an empty list on failure so typing is never interrupted.
export function fetchSuggestions(word) {
  const key = word.toLowerCase();
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (pending.has(key)) return pending.get(key);

  const request = fetch(`/api/transliterate?word=${key}`, {
    credentials: "same-origin",
  })
    .then(async (response) => {
      if (!response.ok) return [];
      const { suggestions } = await response.json();
      cache.set(key, suggestions);
      return suggestions;
    })
    .catch(() => [])
    .finally(() => pending.delete(key));

  pending.set(key, request);
  return request;
}

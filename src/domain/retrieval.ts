export function reciprocalRankFusion(lists: string[][], limit = 8) {
  const scores = new Map<string, number>();
  for (const list of lists)
    for (const [index, id] of [...new Set(list)].entries())
      scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + index + 1));
  return [...scores]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id]) => id);
}
export function validateCitationSelection(ids: string[], known: ReadonlySet<string>) {
  if (ids.some((id) => !known.has(id))) throw new Error('UNSUPPORTED_CITATION');
  return [...new Set(ids)];
}

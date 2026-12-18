/** True when one insertion, deletion or substitution turns `a` into `b` (case-insensitive). */
export function isOneEditApart(a: string, b: string): boolean {
  const swap = a.length > b.length;
  const short = (swap ? b : a).toLowerCase();
  const long = (swap ? a : b).toLowerCase();
  if (short === long || long.length - short.length > 1) return false;

  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.length === long.length
    ? short.slice(i + 1) === long.slice(i + 1)
    : short.slice(i) === long.slice(i + 1);
}

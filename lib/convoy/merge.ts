// Two people changed the same record: keep both sets of changes where they touch different
// boxes. Where both changed the same box differently, the one saved first stays and the
// later person is told (a "clash").

type V = unknown
const isObj = (v: V): v is Record<string, V> => !!v && typeof v === 'object' && !Array.isArray(v)

export const stable = (v: V): string =>
  Array.isArray(v)
    ? '[' + v.map(stable).join(',') + ']'
    : isObj(v)
      ? '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
      : JSON.stringify(v ?? null)

const same = (a: V, b: V) => stable(a) === stable(b)

/** base = last saved copy this device knew; mine = this device now; theirs = saved by someone else. */
export function merge3(base: V, mine: V, theirs: V, path = '', clashes: string[] = []): { value: V; clashes: string[] } {
  if (same(mine, theirs) || same(mine, base)) return { value: theirs, clashes }
  if (same(theirs, base)) return { value: mine, clashes }
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}
    const out: Record<string, V> = {}
    new Set([...Object.keys(mine), ...Object.keys(theirs)]).forEach((k) => {
      out[k] = merge3(b[k], mine[k], theirs[k], path ? `${path}.${k}` : k, clashes).value
    })
    return { value: out, clashes }
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : []
    // rows only added or edited on both sides: merge the old rows, keep both sets of new rows
    if (mine.length >= b.length && theirs.length >= b.length) {
      const out = b.map((x, i) => merge3(x, mine[i], theirs[i], `${path}.${i}`, clashes).value)
      return { value: [...out, ...theirs.slice(b.length), ...mine.slice(b.length)], clashes }
    }
  }
  clashes.push(path)
  return { value: theirs, clashes }
}

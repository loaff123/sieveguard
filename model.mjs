function check(ok, field) {
  if (!ok) throw Error(field)
}
const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b
function dense(a) {
  if (!Array.isArray(a)) return false
  for (let i = 0; i < a.length; ++i) if (!Object.hasOwn(a, i)) return false
  return true
}
export function validate(p) {
  const { units: u, guard, mm, min, max, piles } = p
  const m = mm?.length,
    n = piles?.length
  check(int(u, 1, 100) && int(guard, 0, 1000), 'batch')
  check(
    int(m, 2, 16) &&
      dense(mm) &&
      mm.every(
        (x, i) => x > 0 && x <= 100 && Math.round(x * 1000) / 1000 === x && (!i || x > mm[i - 1]),
      ),
    'mm',
  )
  function curve(a, key) {
    check(
      a?.length === m && dense(a) && a.every((x, i) => int(x, 0, 10000) && (!i || x >= a[i - 1])),
      key,
    )
  }
  curve(min, 'min')
  curve(max, 'max')
  check(min.every((x, i) => x <= max[i]) && min.some((x, i) => x || max[i] < 10000), 'band')
  check(int(n, 2, 6) && dense(piles), 'piles')
  const names = new Set()
  for (const [i, b] of piles.entries()) {
    const id = 'pile ' + (i + 1)
    check(
      typeof b.name === 'string' &&
        /^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,27}$/u.test(b.name) &&
        b.name.trim() === b.name &&
        !names.has(b.name),
      id + ' name',
    )
    names.add(b.name)
    check(int(b.cost, 0, 1000000) && int(b.lo, 0, u) && int(b.hi, b.lo, u), id + ' bounds')
    for (const k of ['low', 'nom', 'high']) curve(b[k], id + ' ' + k)
    check(
      b.nom.every((x, j) => b.low[j] <= x && x <= b.high[j]),
      id + ' envelope',
    )
  }
  const ways = Array.from({ length: n + 1 }, () => new Float64Array(u + 1))
  ways[n][0] = 1
  for (let d = n - 1; d >= 0; --d)
    for (let r = 0; r <= u; ++r)
      for (let t = piles[d].lo; t <= Math.min(piles[d].hi, r); ++t) ways[d][r] += ways[d + 1][r - t]
  check(ways[0][u] > 0, 'supply')
  check(ways[0][u] <= 5000000, 'scale')
  return ways
}

export function parse(s) {
  check(typeof s === 'string' && s.length <= 32768, 'file')
  const lines = s
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim())
    .map((x) => x.split(',').map((t) => t.trim()))
  function row(label, len) {
    const a = lines.shift()
    check(a?.shift() === label && (len === undefined || a.length === len), label)
    return a
  }
  function num(v, d = 2) {
    check(/^\d{1,7}(?:\.\d{1,3})?$/.test(v) && (v.split('.')[1]?.length || 0) <= d, 'number')
    return Math.round(Number(v) * 10 ** d)
  }
  const [u, g] = row('batch', 2)
  const mm = row('mm').map((v) => num(v, 3) / 1000)
  const curve = (k) => row(k, mm.length).map((v) => num(v))
  const p = { units: num(u, 0), guard: num(g), mm, min: curve('min'), max: curve('max'), piles: [] }
  while (lines.length) {
    const [name, c, l, h] = row('pile', 4)
    p.piles.push({
      name,
      cost: num(c),
      lo: num(l, 0),
      hi: num(h, 0),
      low: curve('low'),
      nom: curve('nom'),
      high: curve('high'),
    })
  }
  validate(p)
  return p
}
export function format(p) {
  validate(p)
  const curves = (obj, keys) => keys.map((k) => [k, ...obj[k].map((x) => x / 100)])
  return (
    [
      ['batch', p.units, p.guard / 100],
      ['mm', ...p.mm],
      ...curves(p, ['min', 'max']),
      ...p.piles.flatMap((b) => [
        ['pile', b.name, b.cost / 100, b.lo, b.hi],
        ...curves(b, ['low', 'nom', 'high']),
      ]),
    ]
      .map((a) => a.join(','))
      .join('\n') + '\n'
  )
}

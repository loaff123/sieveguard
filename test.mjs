import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { parse, format, validate } from './model.mjs'
import { solve, audit } from './solve.mjs'

const raw = readFileSync('examples/basin.csv', 'utf8'),
  p = parse(raw)
const r = solve(p)
const copy = () => structuredClone(p)
test('full grid, all k, and deterministic example report', () => {
  assert.equal(r.recipes, 73782)
  assert.deepEqual(r.rows, solve(p, false).rows)
  assert.deepEqual(r, JSON.parse(readFileSync('evidence/basin.json')).solution)
  assert.equal(r.pruned + r.leaves, r.recipes)
})
test('nominal margin lost, restored at k=1, impossible at k=2', () => {
  assert.equal(audit(p, r.rows[0].counts, 1).margin, -15200)
  assert.deepEqual(r.rows[1].counts, [39, 8, 29, 24])
  assert.equal(r.rows[1].margin, 2700)
  assert.equal(r.rows[2].shortfall, 4100)
})
test('KSU aggregate exercise, 30/70 retained converted to passing', () => {
  // Manual table 1.12. #200, #30 and #8. No price or drift claim.
  const q = {
    units: 10,
    guard: 0,
    mm: [0.075, 0.6, 2.36],
    min: [400, 2000, 5500],
    max: [800, 4000, 7000],
    piles: [
      [1900, 7100, 9000],
      [100, 1400, 4900],
    ].map((nom, i) => ({ name: 'P' + i, cost: 1, lo: 0, hi: 10, nom, low: nom, high: nom })),
  }
  const x = audit(q, [3, 7], 0)
  assert.deepEqual(x.nominal, [6400, 31100, 61300])
  assert.equal(100000 - x.nominal[2], 38700)
  assert.notEqual(100000 - x.nominal[2], 38000)
})
test('a pointwise envelope can require more than one whole pile', () => {
  const q = parse(
    'batch,2,0\nmm,1,2\nmin,20,50\nmax,100,100\npile,A,1,1,1\nlow,10,70\nnom,30,70\nhigh,30,70\npile,B,1,1,1\nlow,30,50\nnom,30,70\nhigh,30,70',
  )
  const a = solve(q).rows[1]
  assert.deepEqual(a.low, [4000, 12000])
  assert.deepEqual(a.witness.curve, [4000, 14000])
  assert.equal(a.shortfall, 0)
})
test('CSV round trip, UTF-8, CRLF and thousandths', () => {
  const x = parse(raw.replace('Basalt', '岩料 甲').replaceAll('\n', '\r\n'))
  assert.deepEqual(parse(format(x)), x)
})
test('reject malformed CSV and unsafe names', () => {
  for (const bad of [
    'batch',
    raw + 'x',
    raw.repeat(110),
    ...['1e2', '2.0001', '-3', 'NaN', '', '1%'].map((x) => raw.replace('19.5', x)),
    ...['=SUM()', 'Chips', '<img>', '+a', '@A'].map((x) => raw.replace('Basalt', x)),
  ])
    assert.throws(() => parse(bad))
})
test('reject invalid dimensions, nonmonotone data, trivial band and inconsistent envelopes', () => {
  for (const edit of [
    (q) => (q.guard = 1001),
    (q) => (q.units = 0),
    (q) => (q.mm[1] = 0.01),
    (q) => q.mm.pop(),
    (q) => (q.piles[0].low[0] = 10),
    (q) => (q.piles[0].low[8] = 7900),
    (q) => (q.min[0] = 9500),
    (q) => {
      q.min.fill(0)
      q.max.fill(10000)
    },
    (q) => q.piles.forEach((b) => (b.lo = 30)),
    (q) => q.piles.forEach((b) => (b.hi = 1)),
    (q) => (q.piles[0].hi = 101),
  ]) {
    const q = copy()
    edit(q)
    assert.throws(() => validate(q))
  }
})
test('reject excess allocations before search', () => {
  const q = copy()
  q.piles = Array.from({ length: 6 }, (_, i) => ({ ...p.piles[0], hi: 100, name: 'A' + i }))
  assert.throws(() => solve(q), /scale/)
})
test('invalid submitted counts or budget never scored', () => {
  for (const a of [
    [42, 0, 51, 8],
    [42, 0, 52, 6.1],
    [-1, 2, 52, 47],
    [70, 2, 20, 8],
    [10, 90],
  ])
    assert.throws(() => audit(p, a, 1))
  for (const k of [-1, 1.1, 5]) assert.throws(() => audit(p, r.rows[0].counts, k))
})
test('cost and input order break exact ties', () => {
  const q = copy()
  q.piles = q.piles.map((b, i) => ({ ...p.piles[0], cost: 100, hi: 100, name: 'A' + i }))
  q.piles.forEach((b) => {
    b.low = b.high = b.nom
  })
  assert.deepEqual(solve(q).rows[3].counts, [0, 0, 0, 100])
})
test('reject one altered sieve numerator even if price and recipe match', () => {
  const child = (path) =>
    spawnSync(process.execPath, ['cli.mjs', 'verify', 'examples/basin.csv', path], {
      encoding: 'utf8',
    })
  assert.equal(child('evidence/basin.json').status, 0)
  const bad = child('evidence/damaged.json')
  assert.equal(bad.status, 1)
  assert.match(bad.stderr, /report mismatch/)
})
test('missing array entries never erase a constraint', () => {
  for (const key of ['mm', 'min', 'max', 'low', 'nom', 'high', 'piles']) {
    const q = copy()
    delete (q[key] ?? q.piles[0][key])[key === 'piles' ? 2 : 9]
    assert.throws(() => solve(q))
  }
})
test('reports bind labels, dimensions and manual trial', async () => {
  const { report } = await import('./solve.mjs')
  const renamed = parse(raw.replace('Basalt', 'Other').replace('0.075', '0.08'))
  assert.notEqual(report(p, r), report(renamed, solve(renamed)))
  const out = JSON.parse(report(p, r, 1, r.rows[0].counts))
  assert.equal(out.trial.shortfall, 17700)
  assert.throws(() => report(p, r, 8))
})
test('Basin narrative distinguishes first sieve from binding sieve', () => {
  const stressed = audit(p, r.rows[0].counts, 1)
  assert.equal(stressed.witness.index, 2)
  assert.equal(stressed.witness.curve[0], 22300)
  assert.equal(stressed.witness.curve[2], 74800)
  assert.equal(r.rows[1].low[0], 32700)
  const text = readFileSync('README.md', 'utf8')
  for (const v of [stressed.witness.curve[0], stressed.witness.curve[2], r.rows[1].low[0]])
    assert.equal(text.split(v / (100 * p.units) + '%').length, 3)
})

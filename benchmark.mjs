import { readFileSync } from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import { parse } from './model.mjs'
import { solve, audit } from './solve.mjs'
const basin = parse(readFileSync(new URL('./examples/basin.csv', import.meta.url), 'utf8'))
const seed = 178206
function make(id) {
  const p = structuredClone(basin)
  let s = seed + id
  const rand = (n) => ((s = (Math.imul(1664525, s) + 1013904223) >>> 0) >>> 8) % n
  const big = id >= 100
  const n = big ? [5, 6, 5, 6, 6][id - 100] : 4 + (id % 2)
  p.units = id === 104 ? 53 : big ? (n === 5 ? 100 : 50) : n === 5 ? 24 + rand(10) : 48 + rand(17)
  p.guard = [0, 25, 50, 100][id % 4]
  if (id % 3 === 0) p.min = p.min.map((x, i) => Math.max(0, x - (i + 1) * 50))
  if (id % 3 === 1) p.max = p.max.map((x, i) => Math.min(10000, x + (i + 1) * 25))
  if (id === 102) {
    p.mm = Array.from({ length: 16 }, (_, i) => i + 1)
    p.min = p.mm.map((x) => x * 500)
    p.max = p.mm.map((x) => x * 500 + 1000)
    p.piles = p.piles.map((b) => ({
      ...b,
      nom: p.mm.map((x) => x * 500 + 500),
      low: p.mm.map((x) => x * 500 + 100),
      high: p.mm.map((x) => x * 500 + 900),
    }))
  }
  // Separate stability controls. Zero drift and a known broad band.
  if (id >= 60 && id < 72) {
    if (id % 2 === 0) for (const b of p.piles) b.low = b.high = b.nom
    else {
      p.min = p.min.map((x) => Math.max(0, x - 2000))
      p.max = p.max.map((x) => Math.min(10000, x + 2000))
      for (const b of p.piles) b.hi = p.units
    }
  }
  while (p.piles.length < n) p.piles.push(structuredClone(p.piles[rand(4)]))
  p.piles.forEach((b, i) => {
    b.name = 'Bin ' + i
    b.cost = id === 102 ? 2000 : 1500 + rand(2301)
    b.lo = big ? 0 : rand(3)
    b.hi = big ? p.units : Math.ceil((p.units * (45 + rand(56))) / 100)
    for (const field of ['low', 'high']) {
      const factor = id === 102 ? 100 : 30 + rand(101)
      b[field] = b[field]
        .map((x, j) =>
          Math.max(0, Math.min(10000, b.nom[j] + Math.round(((x - b.nom[j]) * factor) / 100))),
        )
        .sort((a, b) => a - b)
    }
  })
  if (id === 104) {
    // 32 distinct near-parallel constraints and small unequal drifts.
    p.mm = Array.from({ length: 16 }, (_, j) => (j + 1) / 2)
    p.min = p.mm.map((_, j) => 100 + 540 * j)
    p.max = p.min.map((x) => x + 700)
    p.piles.forEach((b, i) => {
      b.cost = 1900 + i
      b.nom = p.min.map((v) => v + 270 + rand(160))
      b.low = b.nom.map((v) => v - 150 - rand(31))
      b.high = b.nom.map((v) => v + 150 + rand(31))
    })
  }
  return p
}
function measure(p, prune, limit) {
  const start = performance.now(),
    solution = solve(p, prune)
  const ms = performance.now() - start
  assert(ms < limit, JSON.stringify({ ms, limit, prune }))
  return { ms: +ms.toFixed(3), solution }
}
// Nominal spreadsheet-style midpoint target, searched on exactly the same grid.
function centre(p) {
  const start = performance.now()
  let best = null,
    score = Infinity,
    price = Infinity,
    recipes = 0
  const counts = []
  function visit(i, r, cost) {
    if (i === p.piles.length) {
      if (r !== 0) return
      ++recipes
      let d = 0
      for (let j = 0; j < p.mm.length; ++j) {
        if (!p.min[j] && p.max[j] === 10000) continue
        let v = 0
        for (let h = 0; h < i; ++h) v += counts[h] * p.piles[h].nom[j]
        d += Math.abs(2 * v - (p.min[j] + p.max[j]) * p.units)
      }
      if (d < score || (d === score && cost < price)) {
        best = counts.slice()
        score = d
        price = cost
      }
      return
    }
    const b = p.piles[i]
    for (let t = i === p.piles.length - 1 ? Math.max(b.lo, r) : b.lo; t <= Math.min(r, b.hi); ++t) {
      counts[i] = t
      visit(i + 1, r - t, cost + t * b.cost)
    }
  }
  visit(0, p.units, 0)
  const row = audit(p, best, 1)
  const time = performance.now() - start
  assert(time < 5000)
  return {
    recipes,
    centralGap: row.shortfall,
    centralCost: row.cost,
    centralMs: +time.toFixed(3),
    centralCounts: best,
  }
}
function trial(id) {
  const p = id === -1 ? basin : make(id)
  const big = id >= 100
  const run = (prune) => measure(p, prune, big ? 20000 : 5000)
  let a, b
  if (!big && id % 2 === 0) b = run(false)
  a = run(true)
  if (!big && !b) b = run(false)
  const { rows, recipes, leaves, visited } = a.solution
  if (b) {
    assert.deepEqual(rows, b.solution.rows)
    assert.equal(recipes, b.solution.leaves)
  }
  const central = big ? null : centre(p)
  if (central) {
    assert.equal(central.recipes, recipes)
    assert(rows[1].shortfall <= central.centralGap)
    if (!central.centralGap) assert(rows[1].cost <= central.centralCost)
  }
  const nominal = rows[0],
    one = rows[1]
  const base = audit(p, nominal.counts, 1)
  assert(one.shortfall <= base.shortfall)
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i],
      prev = rows[i - 1]
    assert(r.shortfall >= prev.shortfall)
    if (!r.shortfall) assert(r.cost >= prev.cost)
  }
  return {
    id,
    ...central,
    units: p.units,
    n: p.piles.length,
    recipes,
    leaves,
    visited,
    ms: a.ms,
    plainMs: b?.ms,
    nominalCost: nominal.cost,
    nominalGap: nominal.shortfall,
    afterDrift: base.shortfall,
    robustGap: one.shortfall,
    robustCost: one.cost,
    counts: one.counts,
    gapByK: rows.map((x) => x.shortfall),
  }
}
if (process.argv[2] === 'fixtures') {
  const ids = [-1, 100, 101, 102, 103, 104, ...Array.from({ length: 12 }, (_, i) => i * 4)]
  const inputs = ids.map((id) => (id === -1 ? basin : make(id)))
  console.log(JSON.stringify(inputs.map((p) => ({ p, rows: solve(p).rows }))))
  process.exitCode = 0
} else {
  solve(basin)
  const medium = Array.from({ length: 48 }, (_, i) => trial(i))
  const count = (f) => medium.filter(f).length
  const sum = (k) => medium.reduce((s, r) => s + r[k], 0)
  const controls = Array.from({ length: 12 }, (_, i) => trial(60 + i))
  const stress = [100, 101, 102, 103, 104].map(trial)
  const example = trial(-1)
  const summary = {
    centralPass: count((r) => !r.centralGap),
    centralRescue: count((r) => r.centralGap && !r.robustGap),
    cheaperThanPassingCentre: count((r) => !r.centralGap && r.robustCost < r.centralCost),
    initialPass: count((r) => !r.nominalGap),
    unchangedPass: count((r) => !r.afterDrift),
    rescued: count((r) => !r.nominalGap && r.afterDrift && !r.robustGap),
    stillShort: count((r) => r.robustGap),
    faster: count((r) => r.ms < r.plainMs),
    ms: +sum('ms').toFixed(3),
    plainMs: +sum('plainMs').toFixed(3),
    recipes: sum('recipes'),
    leaves: sum('leaves'),
  }
  assert(summary.rescued)
  console.log(
    JSON.stringify(
      {
        seed,
        node: process.version,
        cpu: os.cpus()[0].model,
        rssKiB: process.resourceUsage().maxRSS,
        summary,
        example,
        stress,
        controls,
        medium,
      },
      null,
      2,
    ),
  )
}

import { validate, format } from './model.mjs'

function sides(p) {
  return p.mm.flatMap((_, index) =>
    ['min', 'max'].flatMap((side) => {
      const sign = side === 'min' ? 1 : -1
      const limit = p[side][index]
      if (limit === (sign === 1 ? 0 : 10000)) return []
      return [
        {
          a: p.piles.map((b) => sign * (b.nom[index] - limit)),
          loss: p.piles.map((b) => sign * (b.nom[index] - b[sign === 1 ? 'low' : 'high'][index])),
        },
      ]
    }),
  )
}

export function audit(p, counts, k) {
  validate(p)
  if (
    !Number.isInteger(k) ||
    k < 0 ||
    k > p.piles.length ||
    !Array.isArray(counts) ||
    counts.length !== p.piles.length ||
    !p.piles.every(
      (b, i) =>
        Object.hasOwn(counts, i) &&
        Number.isInteger(counts[i]) &&
        counts[i] >= b.lo &&
        counts[i] <= b.hi,
    ) ||
    counts.reduce((a, b) => a + b, 0) !== p.units
  )
    throw Error('counts')
  const sum = (f) => p.piles.reduce((s, b, i) => s + counts[i] * f(b, i), 0)
  const cost = sum((b) => b.cost)
  const nominal = p.mm.map((_, j) => sum((b) => b.nom[j]))
  const low = nominal.slice(),
    high = nominal.slice()
  let margin = Infinity,
    witness
  for (let j = 0; j < p.mm.length; ++j)
    for (const side of ['min', 'max']) {
      const lower = side === 'min',
        field = lower ? 'low' : 'high'
      const deltas = p.piles.map((b, i) => Math.abs(b[field][j] - b.nom[j]) * counts[i])
      const piles = deltas
        .map((_, i) => i)
        .sort((a, b) => deltas[b] - deltas[a])
        .slice(0, k)
        .filter((i) => deltas[i])
      const curve = p.mm.map((_, s) => sum((b, i) => b[piles.includes(i) ? field : 'nom'][s]))
      const endpoint = lower ? low : high
      endpoint[j] = curve[j]
      if (p[side][j] === (lower ? 0 : 10000)) continue
      const slack = (lower ? 1 : -1) * (curve[j] - p[side][j] * p.units)
      if (slack < margin) {
        margin = slack
        witness = { index: j, side, piles, curve }
      }
    }
  return {
    k,
    counts: [...counts],
    cost,
    margin,
    shortfall: Math.max(0, p.guard * p.units - margin),
    nominal,
    low,
    high,
    witness,
  }
}

// Maximise a linear form over the remaining bounded integer units.
function fill(p, d, coeff) {
  const order = p.piles
    .map((_, i) => i)
    .slice(d)
    .sort((i, j) => coeff[j] - coeff[i])
  const a = new Float64Array(p.units + 1)
  let r = 0,
    v = 0
  for (const i of order) {
    r += p.piles[i].lo
    v += p.piles[i].lo * coeff[i]
  }
  a[r] = v
  for (const i of order)
    for (let t = p.piles[i].lo; t < p.piles[i].hi && r < p.units; ++t) a[++r] = v += coeff[i]
  return a
}

export function solve(p, prune = true) {
  const ways = validate(p),
    { units: u, piles } = p,
    n = piles.length,
    guard = p.guard * u
  const best = Array(n + 1).fill(null),
    counts = Array(n).fill(0)
  const rows = [...new Map(sides(p).map((x) => [JSON.stringify(x), x])).values()]
  const prices = piles.map((b) => -b.cost)
  const levels = Array.from({ length: n + 1 }, (_, d) => {
    const m = Math.max(1, n - d)
    const bounds = rows.map(({ a, loss }) => {
      // Consider each split of k across prefix and suffix.
      // use the average of all subsets of size q as an upper bound.
      return Array.from({ length: n - d + 1 }, (_, q) =>
        fill(
          p,
          d,
          a.map((x, i) => m * x - q * loss[i]),
        ),
      )
    })
    return { bounds, cheap: fill(p, d, prices) }
  })
  const prefix = new Float64Array(n + 1)
  const margins = new Float64Array(n + 1),
    losses = new Float64Array(n)
  let visited = 0,
    pruned = 0,
    leaves = 0
  function improves(k, cost) {
    const b = best[k],
      gap = Math.max(0, guard - margins[k])
    return (
      !b ||
      gap < b.shortfall ||
      (gap === b.shortfall && (cost < b.cost || (cost === b.cost && margins[k] > b.margin)))
    )
  }
  function visit(d, r, price) {
    if (!ways[d][r]) return
    if (d === n - 1) {
      counts[d] = r
      visit(n, 0, price + r * piles[d].cost)
      return
    }
    ++visited
    if (d === n || prune) {
      const { bounds, cheap } = levels[d]
      const cost = price - cheap[r]
      margins.fill(Infinity)
      for (let s = 0; s < rows.length; ++s) {
        const { a, loss } = rows[s],
          tail = bounds[s]
        let sum = 0
        for (let i = 0; i < d; ++i) {
          sum += counts[i] * a[i]
          const v = counts[i] * loss[i]
          let j = i
          while (j > 0 && losses[j - 1] < v) {
            losses[j] = losses[j - 1]
            --j
          }
          losses[j] = v
        }
        prefix[0] = sum
        for (let j = 1; j <= d; ++j) prefix[j] = prefix[j - 1] - losses[j - 1]
        if (d === n) {
          for (let k = 0; k <= n; ++k) margins[k] = Math.min(margins[k], prefix[k])
        } else {
          const m = n - d
          for (let q = 0; q <= m; ++q) {
            const upper = Math.floor(tail[q][r] / m)
            for (let j = 0; j <= d; ++j)
              margins[q + j] = Math.min(margins[q + j], prefix[j] + upper)
          }
        }
        if (prune && (s % 3 === 2 || s === rows.length - 1) && (d < n || s < rows.length - 1)) {
          let possible = false
          for (let k = 0; k <= n; ++k)
            if (improves(k, cost)) {
              possible = true
              break
            }
          if (!possible) {
            pruned += ways[d][r]
            return
          }
        }
      }
      if (d === n) {
        ++leaves
        for (let k = 0; k <= n; ++k)
          if (improves(k, cost))
            best[k] = {
              counts: counts.slice(),
              cost,
              margin: margins[k],
              shortfall: Math.max(0, guard - margins[k]),
            }
        return
      }
    }
    // Increasing DFS order breaks all remaining ties lexicographically.
    const b = piles[d]
    for (let t = b.lo; t <= Math.min(r, b.hi); ++t) {
      counts[d] = t
      visit(d + 1, r - t, price + t * b.cost)
    }
  }
  visit(0, u, 0)
  if (leaves + pruned !== ways[0][u]) throw Error('coverage')
  return {
    recipes: ways[0][u],
    leaves,
    pruned,
    visited,
    rows: best.map((b, k) => {
      const x = audit(p, b.counts, k)
      if (x.margin !== b.margin || x.cost !== b.cost || x.shortfall !== b.shortfall)
        throw Error('replay')
      return x
    }),
  }
}

export function report(p, solution, k = 1, trial = null) {
  if (!Number.isInteger(k) || k < 0 || k > p.piles.length) throw Error('k')
  return (
    JSON.stringify(
      {
        unitsNote:
          'Divide cost by units for cents per dry tonne. Divide curve, margin and shortfall by units for basis points.',
        input: format(p),
        k,
        trial: trial === null ? null : audit(p, trial, k),
        solution,
      },
      null,
      2,
    ) + '\n'
  )
}

"""Exhaustive small-case oracle. Run with python3 reference.py beside batch.mjs."""

import json
import random
import subprocess
from collections import Counter
from itertools import combinations, product
from pathlib import Path

SEED = 213227
CASES = 240


def generate(rng, i):
    n, mode = 2 + i % 5, i % 8
    units = rng.randint(2, 5 if n >= 5 else 8) if i else 1
    size = rng.randint(2, 6) if i % 37 else 16
    guard = rng.choice([0, 1, 50, 1000, rng.randint(1, 999)])
    # A known allocation guarantees that the bounds themselves are consistent.
    draws = rng.choices(range(n), k=units)
    anchor = [draws.count(j) for j in range(n)]
    piles = []
    for j, count in enumerate(anchor):
        nom = sorted(rng.randint(500, 9000) for _ in range(size))
        low = sorted(max(0, x - rng.randint(0, 900)) for x in nom)
        high = sorted(min(10000, x + rng.randint(0, 900)) for x in nom)
        lo, hi = rng.randint(0, count), rng.randint(count, units)
        cost = rng.choice([100, 100, 101, rng.randint(1, 5000)])
        if mode == 0:  # identical costs and curves, exact guard equality for every k
            lo, hi, cost = 0, units, 100
            low = nom = high = [2000 + 300 * s for s in range(size)]
        if mode == 1:  # even the most favourable endpoint misses a required limit
            high = [min(9500, x) for x in high]
        if mode == 2:  # no degrees of freedom
            lo = hi = count
        if mode == 3:
            cost = 100
        piles.append(dict(name=f"P{j}", lo=lo, hi=hi, cost=cost, low=low, nom=nom, high=high))

    target = [sum(c * p["nom"][s] for c, p in zip(anchor, piles)) // units
              for s in range(size)]
    width = guard if mode == 0 else rng.randint(0, 1750)
    lower = [max(0, x - width) for x in target]
    upper = [min(10000, x + width) for x in target]
    if mode == 1:
        lower[-1], upper[-1] = 9900, 10000
    if mode == 4:
        lower = [0] * size
    if mode == 5:
        upper = [10000] * size
    if not any(lower) and all(x == 10000 for x in upper):
        upper[0] = 9999
    return dict(units=units, guard=guard, mm=[(s + 1) / 8 for s in range(size)],
                min=lower, max=upper, piles=piles)


def blend(model, counts, subset, endpoint):
    curves = [p[endpoint if j in subset else "nom"] for j, p in enumerate(model["piles"])]
    return [sum(a * b for a, b in zip(counts, values)) for values in zip(*curves)]


def limits(model):
    return {(s, side): (sign, value * model["units"])
            for side, sign, ignored in [("min", 1, 0), ("max", -1, 10000)]
            for s, value in enumerate(model[side]) if value != ignored}


def oracle(model, stats):
    piles = model["piles"]
    n = len(piles)
    active = limits(model)
    threshold = model["guard"] * model["units"]
    best = [None] * (n + 1)
    ties = [0] * (n + 1)
    for counts in product(*(range(p["lo"], p["hi"] + 1) for p in piles)):
        if sum(counts) != model["units"]:
            continue
        stats["allocations"] += 1
        cost = sum(c * p["cost"] for c, p in zip(counts, piles))
        margin = float("inf")
        for k in range(n + 1):
            # Keep the previous minimum to include all subsets smaller than k.
            # Each active limit is monotone in every source with nonnegative mass.
            for subset in combinations(range(n), k):
                for endpoint in (("low", "high") if k else ("nom",)):
                    curve = blend(model, counts, subset, endpoint)
                    stats["endpoint_scenarios"] += 1
                    margin = min(margin, min(sign * (curve[s] - bound)
                                             for (s, _), (sign, bound) in active.items()))
            key = (max(0, threshold - margin), cost, -margin, counts)
            if best[k] is None or key[:3] < best[k][:3]:
                best[k], ties[k] = key, 1
            elif key[:3] == best[k][:3]:
                ties[k] += 1
                best[k] = min(best[k], key)
    stats["rows_tied_before_tuple"] += sum(t > 1 for t in ties)
    return best


def require(condition, detail):
    if not condition:
        raise AssertionError(detail)


def check(model, result, stats):
    expected = oracle(model, stats)
    rows = result["rows"]
    require(len(rows) == len(expected), "incorrect row count")
    for k, (row, (shortfall, cost, neg_margin, counts)) in enumerate(zip(rows, expected)):
        margin = -neg_margin
        objective = [k, shortfall, cost, margin, *counts]
        actual = [row["k"], row["shortfall"], row["cost"], row["margin"], *row["counts"]]
        require(all(type(x) is int for x in actual) and actual == objective,
                dict(k=k, expected=objective, actual=actual))
        w = row["witness"]
        s, side, subset = w["index"], w["side"], w["piles"]
        require(type(s) is int and (s, side) in limits(model), "inactive witness limit")
        require(isinstance(subset, list) and len(set(subset)) == len(subset) <= k
                and all(type(j) is int and 0 <= j < len(counts) for j in subset),
                "invalid witness subset")
        curve = blend(model, counts, subset, "low" if side == "min" else "high")
        require(w["curve"] == curve and all(type(x) is int for x in w["curve"]),
                "reported witness curve differs from replay")
        sign, bound = limits(model)[s, side]
        require(sign * (curve[s] - bound) == margin, "witness does not attain worst margin")
        stats["rows"] += 1
        stats["rows_below_guard"] += shortfall > 0
        stats["rows_outside_limits"] += margin < 0
        stats["rows_exact_guard"] += margin == model["guard"] * model["units"]


def main():
    rng = random.Random(SEED)
    models = [generate(rng, i) for i in range(CASES)]
    proc = subprocess.run(["node", "batch.mjs"], cwd=Path(__file__).resolve().parent,
                          input=json.dumps(models), text=True, capture_output=True)
    require(proc.returncode == 0, dict(stderr=proc.stderr, seed=SEED, models=models))
    results = json.loads(proc.stdout)
    require(len(results) == CASES, "batch length mismatch")
    stats = Counter(seed=SEED, models=CASES, mismatches=0)
    for i, (model, result) in enumerate(zip(models, results)):
        try:
            check(model, result, stats)
        except Exception as error:
            raise AssertionError(json.dumps(dict(case=i, model=model, result=result,
                                                 reason=str(error)))) from error
    print(json.dumps(stats, sort_keys=True))


if __name__ == "__main__":
    main()

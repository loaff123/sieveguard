"""Independent mixed-integer formulation for larger grids, SciPy/HiGHS."""
import json
from itertools import combinations
import subprocess
import sys
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp


def optimise(p, k, presolve=False):
    bins, u = p['piles'], p['units']
    n = len(bins)
    goal = u * p['guard']
    lower = [b['lo'] for b in bins] + [-10000*u]
    upper = [b['hi'] for b in bins] + [goal]
    # One integer variable per source plus the guaranteed signed margin.
    a, left, right = [[1]*n+[0]], [u], [u]
    for group in combinations(range(n), k):
        for j in range(len(p['mm'])):
            for side, curve, sign, trivial in [('min','low',1,0),('max','high',-1,10000)]:
                limit = p[side][j]
                if limit == trivial:
                    continue
                a.append([sign*b[curve if i in group else 'nom'][j]
                          for i,b in enumerate(bins)] + [-1])
                left.append(u*limit*sign)
                right.append(np.inf)

    def stage(c):
        res = milp(c, integrality=1, bounds=Bounds(lower, upper),
                   constraints=LinearConstraint(a, left, right),
                   options={'presolve':presolve, 'mip_rel_gap':0, 'time_limit':20})
        assert res.success, (k,lower,upper,c,a[-1],left[-1],res.message)
        x = np.rint(res.x).astype(np.int64)
        assert np.all(x >= lower) and np.all(x <= upper)
        val = np.asarray(a) @ x
        assert np.all(val >= left) and np.all(val <= right)
        return x.tolist()

    margin = [0]*n + [-1]
    lower[-1] = stage(margin)[-1]
    gap = goal - lower[-1]
    upper[-1] = u*10000
    costs = [b['cost'] for b in bins] + [0]
    v = stage(costs)
    cost = sum(i*j for i,j in zip(v,costs))
    a.append(costs)
    left.append(cost)
    right.append(cost)
    # Check that the solution from stage two still satisfies every
    # integer constraint, including the price equality just added.
    assert all(l <= sum(x*y for x,y in zip(v,row)) <= r
               for row,l,r in zip(a,left,right))
    if presolve:
        print('Feasible cost witness', v, cost, flush=True)
    lower[-1] = stage(margin)[-1]
    for i in range(n-1):
        v = stage([int(j==i) for j in range(n+1)])
        lower[i] = upper[i] = v[i]
    return gap, cost, lower[-1], v[:-1]


if __name__ == '__main__':
    assert __debug__
    records = json.loads(subprocess.check_output(['node','benchmark.mjs','fixtures']))
    if '--diagnose' in sys.argv:
        print(optimise(records[0]['p'],4,True))
        sys.exit(0)
    rows = stages = 0
    for i, record in enumerate(records):
        for k, row in enumerate(record['rows']):
            target = row['shortfall'],row['cost'],row['margin'],row['counts']
            result = optimise(record['p'], k)
            assert result == target, (i,k,result,target)
            rows += 1
            stages += len(result[-1])+2
    print(json.dumps(dict(models=len(records),rows=rows,stages=stages,mismatches=0)))

# Whole-unit blending under simultaneous stockpile drift

## Decision and context

The Basin trial has 73,782 allocations after source bounds. Its least expensive nominal blend touches the requested 0.25 percentage point buffer. At one drifting source the least expensive qualifying blend costs 2.775 more per dry tonne. Even the best two-source guarantee misses the buffer by 0.41 points. A lab can now ask which source curve needs rechecking before making a trial batch.

The [FHWA field guide](https://www.fhwa.dot.gov/pavement/concrete/pubs/hif15019.pdf) calls for comparing delivered grading with the design and setting tolerances by sieve. The [Kansas State training manual](https://www.salina.k-state.edu/documents/outreach/training/cit/cit_workbooks/Online%20Superpave%20Manual%202020-2021.pdf) illustrates trial blending and spreadsheet calculations. [Kikuchi, Kronprasert and Easa](https://doi.org/10.1061/(ASCE)CO.1943-7862.0000557) describe how cost-driven blends can sit on limits. [Lertworawanich](https://ph02.tci-thaijo.org/index.php/eit-researchjournal/article/view/245514) studies cost and probabilistic risk. Here the user selects how many entire stockpiles can vary. The value of that control for operators remains a design hypothesis. There was no operator study or plant trial.

## Contract and proof

Each count xᵢ is a whole number between source bounds, with sum U. Every increment has the same dry mass. For a sieve j, nominal passing is the dry mass weighted mean of nominal inputs. At most k stockpiles may independently adopt any nondecreasing curve between their pointwise low and high curves. All curves use the same sieve openings. Counts and unit prices stay fixed.

Work in hundredths of percentage points (basis points) without dividing by U. For each active lower bound L, nominal signed slack has coefficients aᵢ = nominalᵢ − L and loss coefficients bᵢ = nominalᵢ − lowᵢ. For an upper bound H these are H − nominalᵢ and highᵢ − nominalᵢ. Ignore lower zero and upper 100%. At a single side the exact worst slack numerator is

    sum(xᵢ aᵢ) − sum of the k largest xᵢ bᵢ.

Every loss is nonnegative. Choosing the k largest and substituting each affected pile's entire corresponding endpoint curve attains the bound, since both endpoints are valid monotone curves. Taking the minimum across sides gives the worst guaranteed margin M. Different sieves may attain their extrema in different scenarios. Only the highlighted limiting scenario is drawn as one complete blend curve. The chart uses equal spacing by sieve index and the line between openings is a visual guide.

For requested buffer G in basis points, minimise the tuple

    (max(0, U G − M), sum(xᵢ priceᵢ), −M, x₁, …, xₙ).

A positive first coordinate rules out a qualifying grid point. It gives the smallest uniform deficit against the requested buffer, including any grading violation. Prices are integer cents per dry tonne. Reported blend cost in currency per dry tonne equals the second coordinate divided by 100U. Divide signed margin, gap and passing numerators by 100U for percentage points or percent. Witness indices are zero based. Sieve and pile names are tied to the input order. All products and counts are safely below 2^53 under the enforced caps. Decimal inputs are validated before scaling and rounding to integers.

### Search

1. Count the exact completions for each suffix and remaining total with a bounded sum recurrence. Reject impossible supply and grids over five million allocations.
2. Visit prefixes in ascending count order. The last count is forced. For one side split k changes into j in the prefix and q in the suffix. Subtract the largest j assigned losses exactly.
3. For m unassigned sources, the worst suffix slack is at most the mean over uniformly chosen subsets of size q. Each source is included with frequency q/m. To bound all suffix completions, maximise the resulting linear form with coefficients m aᵢ − q bᵢ. Start at minima and spend the remaining units on the largest coefficients first. An exchange of one unit proves optimality. Divide by m and round down because true slack numerators are integers.
4. Minimise the upper bound over splits and active sides. A separate cheapest fill bounds cost below. A prefix is discarded only when no k can improve its incumbent, even under these optimistic bounds. Lexicographic visitation makes a later tied tuple dispensable. At leaves the loss rule is exact. The independent audit routine recomputes margins and the limiting curve for every winner.

With n piles, S active sides and V visited prefixes, the search uses O(V S n²) scoring work plus at most U child checks per prefix. Precomputed fill tables use O(S n² U) storage. Worst-case search still grows combinatorially. Identical signed coefficient rows are collapsed. The reported leaves count full scores. Pruned includes both discarded subtrees and allocations rejected on a partial set of limits. Their sum must equal the original recipe count.

## Reproduction and validation

See [commands](README.md). Source and Pages builds use explicit file lists. Inputs stay in memory. The worker, browser and CLI share the same JS solver. Inputs and prices appear in downloaded reports. Reports contain no signature. Verification regenerates the output from the supplied CSV, selection and trial. A different internally consistent trial can pass replay.

| Check | Evidence |
|---|---|
| Independent enumeration | [Python oracle](reference.py) with seed 213227 enumerated 3,739 allocations and 301,789 endpoint scenarios in 240 small models. [1,200 rows](evidence/reference.json) matched, including 150 ties before input order, 152 exact buffer equalities and 476 misses. The oracle replays the reported attaining subset. |
| Separate integer program | [SciPy/HiGHS](crosscheck.py) used explicit subset inequalities. It solved for the capped margin, cost, uncapped margin and successive counts. Integer constraints were checked after rounding each incumbent. [642 stages, 98 rows](evidence/milp.json) matched across Basin, 12 medium models and five stresses. Floating-point solver agreement is supporting evidence. |
| Adverse solver result | With presolve enabled on this build, Basin k=4 returned a [false infeasibility](evidence/diagnostic.txt) after fixing cost. The preceding counts 31,27,12,30 satisfy the exact added equality and all bounds at margin numerator −2400. Run `.venv/bin/python -I -B crosscheck.py --diagnose` to attempt reproduction. An assertion is expected on the affected build. Root cause inside the solver remains unknown. The normal comparison disables presolve. |
| Arithmetic fixture | The Kansas manual Table 1.12 gives #8 retained values 10% and 51%. Weighting 30/70 yields 38.7%, hence 61.3% passing. The printed total reads 38. The test uses unrounded products and also checks #30 and #200. The sample quarry is unrelated to these textbook numbers. |
| Fault injection | [Damaged report](evidence/damaged.json) changes one witness numerator. The CLI rejects it. Tests cover missing array entries, invalid curves and supply, ties, input binding and an unattainable combination of per-sieve minima. |
| Product review | Fixed sparse arrays skipping a sieve, diverging browser and CLI formats, and optimised status tiles remaining during manual trials. [Chromium checks](evidence/browser.txt) include two languages, keyboard and focus, grid scrolling, invalid files, manual trials, infeasibility, input round trip, report corruption, console and network checks, reload and four viewport widths. No physical phone or screen reader was tested. |

## Paired measurements

[Raw results](evidence/benchmark.json) use the generator in [benchmark.mjs](benchmark.mjs), seed 178206 plus case ID. The 48 medium cases vary Basin costs, source availability, tolerances and drift widths. They share curves and are neither independent field observations nor estimates of real pass rates. Every method uses the same bounded integer grid. The midpoint baseline minimises total absolute nominal distance to active sieve interval midpoints, breaking ties by price and then input order. It has no hard guard constraint. The nominal cost baseline uses the exact optimiser with k=0. All resulting blends are tested at k=1.

| Selection | Meets one-pile target out of 48 |
|---|---:|
| Cheapest nominal, or minimum deficit if necessary | 0 |
| Closest to nominal midpoints | 11 |
| Whole-unit search with one change | 30 |

Four cases already missed at k=0. The other 44 nominal winners were sensitive to drift. The constrained search recovered 19 cases beyond the midpoint rule and was cheaper on all 11 where that rule passed. Eighteen remained short. Robustness can cost more than nominal optimisation. In the separate Basin example the midpoint recipe 33,19,29,19 costs 24.595 and misses the one-pile target by 0.48 points. Of 12 additional controls, six have zero drift and preserve nominal feasibility. In the six widened-band controls the cheapest nominal mixes still fail at k=1, while all six midpoint mixes pass.

On one AMD EPYC 9V74 logical CPU, Linux, Node 24.22.3, V8 old-space 256 MiB, each normal method had a 5 second ceiling. The full search and the same search without pruning alternated order and agreed on every row. Across 974,810 medium allocations, 61,213 reached full scoring. The total recorded sweep time was 540.658 ms against 1,074.237 ms without pruning. The bounded run was slower on IDs 1 and 6. The midpoint rule only selects one recipe and need not be slower. Times include in-process planning and final audits, excluding input generation and startup. One run per method gives an engineering check, not a stable speed ratio.

Stress IDs 100–104 include 4,598,126 allocations at five piles, 3,478,761 at six, equal-cost repeated curves, and a 16-sieve six-source grid of 4,582,116. Each bounded sweep passed its 20 second ceiling. The largest observed time was 2.587 s rounded. Peak Node process RSS was 58,620 KiB. Old-space is separate from RSS. Timings vary by machine. The independent mixed-integer comparison has its own 20 second per-stage timeout and no role in browser output.

The MIT distribution contains original code and illustrative inputs. Test-only dependencies are NumPy and SciPy (BSD and bundled component notices), Playwright (Apache-2.0), greenlet (MIT and PSF), pyee (MIT) and typing_extensions (PSF). System Chromium is separate. No wheels, browsers, fonts or external data files are redistributed.

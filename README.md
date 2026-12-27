# SieveGuard

[Open SieveGuard](https://loaff123.github.io/sieveguard/) · [简体中文](#简体中文)

The cheapest trial blend in the Basin example costs $21.93 per dry tonne. If the crushed sand runs coarse, passing at 0.075 mm drops to 2.23% against a 3% minimum. The largest miss occurs at 0.3 mm, where 7.48% passes against a 9% minimum. Changing four feed settings to **39, 8, 29 and 24** keeps at least 3.27% passing at 0.075 mm when any one stockpile drifts within its stated range. The price rises to $24.705 per dry tonne.

SieveGuard helps a materials lab screen aggregate blends before a trial. It finds the lowest price on a whole-unit grid for each number of stockpiles that may change together. If the target cannot be met, it reports the smallest possible shortfall and a set of curves that actually exposes the limit. You can also test a fixed blend. All calculations run on your device.

## Try the example

With Node 24, run `node cli.mjs demo` offline. No packages are needed. The input is [basin.csv](examples/basin.csv) and the full expected output is [basin.json](evidence/basin.json).

| Piles allowed to drift | Units in input order | Cost per dry tonne | Worst margin | Shortfall against 0.25 pp |
|---|---|---:|---:|---:|
| 0 | 42, 0, 51, 7 | $21.9300 | 0.25 pp | 0 |
| 1 | 39, 8, 29, 24 | $24.7050 | 0.27 pp | 0 |
| 2 | 38, 19, 12, 31 | $26.1500 | −0.16 pp | 0.41 pp |

The last row is infeasible. All examples and prices are synthetic. One percentage point (pp) equals 100 basis points. The sample has 100 equal units, so counts happen to equal percentages.

To run the browser lab locally, use `python3 -m http.server 8046 --bind 127.0.0.1` and open http://127.0.0.1:8046/. The module worker requires HTTP.

1. Choose **1 pile** and inspect the highlighted sieve. The dashed line uses one specific set of adverse stockpiles. Lowest and highest in the table are separate limits per sieve. They may require different stockpiles.
2. Choose **Test a mix → Use nominal mix → Check mix**. Change the drift count while keeping those feed settings fixed. Select **Return to solver** to resume optimisation.
3. Under **Edit inputs**, change a price or the required margin in the grid. Use **Edit raw CSV** to add sieves or sources. Save the CSV before closing. **Solve blend** replaces the current trial. Reload resets all changes.
4. Download the sieve table or **Export report**. The JSON contains the input, the selected drift count, any manual trial and all solver results. Reports include your source names and prices.

## Input and replay

Use UTF-8 comma-separated rows in this order, without quotes or thousands separators. For portability keep the file under 32 KiB. Use a decimal point and up to two decimal places except for sieve openings.

| Row | Values |
|---|---|
| batch | Total whole units (1–100), required margin (0–10 pp) |
| mm | 2–16 strictly increasing openings above 0 and up to 100 mm, up to three decimal places |
| min, max | Two rows of cumulative percentage passing, ascending or flat |
| pile | Unique name, price per dry tonne (0–10000), integer minimum and maximum units |
| low, nom, high | Three passing curves, nondecreasing and ordered at each sieve, 0–100% |

Repeat the last four rows for each of 2–6 sources. Names start with a letter or number and may contain letters, digits, spaces, dots, underscores and hyphens, up to 28 characters. The search rejects more than 5,000,000 allocations after supply bounds. A lower limit of 0% and an upper limit of 100% are inactive. At least one side must be active.

```sh
node cli.mjs solve examples/basin.csv > plan.json
node cli.mjs check examples/basin.csv 42,0,51,7 > trial.json
node cli.mjs verify examples/basin.csv trial.json
node cli.mjs verify examples/basin.csv evidence/basin.json
```

The CLI selects one drifting pile by default and includes every optimised scenario. Check adds the specified fixed trial at that setting. Verify also accepts browser reports and replays their selected setting and trial against the supplied input. Use a byte-preserving shell for redirection. Reformatting the report will fail replay. A replay checks consistency, not authorship.

## Reproduce the checks

From a fresh source archive, first run `sha256sum -c MANIFEST.sha256` inside SieveGuard. The manifest is generated at packaging time. Use Linux, Python 3.12, Node 24 and Chromium on PATH. See [tested versions](runtime.lock).

```sh
node --test test.mjs
sh bench.sh > measurements.json
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -I -B reference.py
.venv/bin/python -I -B crosscheck.py
.venv/bin/python -I -B browser.py shots
python3 -B release.py --site site.zip
python3 -B release.py source.zip
```

Use fresh output paths. The JS solver matched exhaustive scenario enumeration on 240 small problems and a separate integer program on 18 larger problems. In 48 synthetic trials with one drifting source, a nominal midpoint rule met the buffer 11 times and the constrained search met it 30 times. See [methods, counterexamples and timings](REPORT.md) and [raw measurements](evidence/benchmark.json).

**Scope.** The result is exact for the specified grid and curve envelopes. It gives no failure probabilities. Check moisture, batching accuracy, segregation, material properties, contractual requirements and field performance separately. Always confirm with laboratory testing. [MIT licence](LICENSE).

## 简体中文

在模拟案例中，按标称值选出的最低成本方案每干吨成本为 21.93（示例价格以 \$ 表示）。若机制砂偏粗，0.075 毫米筛孔的通过率可降至 2.23%，低于 3% 的下限。偏差最大的筛孔为 0.3 毫米，通过率为 7.48%，下限为 9%。改用 **39、8、29、24 份**，每干吨成本变为 24.705，任一料堆在设定范围内偏移时，0.075 毫米筛孔的通过率仍至少为 3.27%。

使用 Node 24 运行 `node cli.mjs demo` 即可离线试算。网页可通过 `python3 -m http.server 8046 --bind 127.0.0.1` 启动，打开 http://127.0.0.1:8046/ 后切换简体中文。

- 选择允许同时偏移的料堆数。橙色虚线来自能够同时出现的一组完整曲线，表中逐筛极值可能来自不同组合。点击“试算配方”可固定配方，逐档检查。
- 在“编辑输入”中改价、调整余量或导入[示例 CSV](examples/basin.csv)。每份干质量相等。输入 1–100 份、2–6 个料堆、2–16 个递增筛孔和各料堆的累计通过率上下界与标称值。有效配方总数不超过五百万。下限 0% 和上限 100% 不计余量。
- 先满足目标余量，再选最低成本。若允许两个料堆同时偏移，示例中最佳余量为 −0.16 个百分点，距离目标 0.25 仍差 0.41。此时展示的配方不可行。
- 修改后请在刷新前保存 CSV 和报告。将上方 verify 命令的输入和报告路径换成下载的文件，即可复核。精确最优仅在给定份数、用量和偏移模型内成立。本工具不估计失效概率，不涵盖含水率、离析、计量误差或成品性能，需要实验室和现场验证。

48 组模拟试验中，按标称值接近区间中点的方案有 11 组达到单料堆偏移目标，约束求解有 30 组达到。测试、复现命令与许可见上文，详见[技术报告](REPORT.md)。

import { grid } from './grid.mjs'
import { parse, format, validate } from './model.mjs'
import { audit, report } from './solve.mjs'
const $ = (s) => document.getElementById(s)
let zh = false,
  sample,
  p,
  answer,
  trial,
  k = 1,
  busy = false
const t = (en, cn) => (zh ? cn : en)
const strings = {
  hint: ['Scroll the table horizontally for all limits.', '左右滑动表格查看全部数值。'],
  tag: ['Aggregate blend planner', '骨料配比工作台'],
  edit: ['Edit inputs', '编辑输入'],
  export: ['Export report', '导出报告'],
  levels: ['Stockpiles allowed to drift', '允许同时偏移的料堆数'],
  info: ['How to read this', '使用说明'],
  grading: ['Gradation curve', '级配曲线'],
  band: ['Passing limits', '通过率区间'],
  nom: ['Nominal', '标称值'],
  witness: ['Limiting case', '临界情形'],
  test: ['Test a mix', '试算配方'],
  details: ['Sieve checks', '逐筛核对'],
  sheet: ['Download table', '下载表格'],
  footer: [
    'Dry mass only. Screen a trial blend, then confirm with laboratory tests.',
    '仅按干质量试算。请通过实验室检测确认配方。',
  ],
  close: ['Close', '关闭'],
  open: ['Open CSV', '打开 CSV'],
  reset: ['Load example', '载入示例'],
  csv: ['Save CSV', '保存 CSV'],
  input: ['Blend data · CSV', '配比数据 · CSV'],
  apply: ['Solve blend', '求解配比'],
  note: [
    'Batch gives total units and the required margin in percentage points (0–10). Enter increasing sieve sizes in mm and cumulative passing limits in %. Each pile row gives name, price per dry tonne, minimum and maximum whole units. Follow with low, nominal and high passing curves. Keep the row keys as shown.',
    'batch 行为总份数和目标余量（0–10 个百分点）。按升序输入筛孔尺寸（毫米）及累计通过率上下限（%）。每个 pile 行依次为名称、每干吨价格、最少和最多份数，后接通过率的下界、标称值和上界。保留英文行名。',
  ],
  testNote: [
    'Enter whole units within the source bounds. Your trial stays fixed as you change the drift count.',
    '在各料堆允许的范围内输入整数份数。改变偏移数量时，试算配比保持不变。',
  ],
  cheap: ['Use nominal mix', '使用标称方案'],
  try: ['Check mix', '检查配方'],
  how: [
    'Each unit has the same dry mass. Select how many stockpiles may simultaneously deviate from their nominal values. Each affected pile may take any increasing or flat passing curve inside its low and high curves. This is a scenario count, not a probability.',
    '各份的干质量相同。选择最多有几个料堆可同时偏离标称值。偏移料堆可在其上下界之间取任意非递减通过率曲线。数量不代表概率。',
  ],
  how2: [
    'The lowest cost among blends meeting the margin is shown. In trial mode, all tiles refer to your fixed mix. If none work, the smallest shortfall is shown instead. A 0% lower or 100% upper limit is ignored. Negative margin means a grading limit can be breached. A positive margin may still miss the requested buffer.',
    '先满足目标余量，再选成本最低的配方。试算时所有档位均对应你的固定配方。无解时展示缺口最小的配方。下限 0% 和上限 100% 不参与余量计算。余量为负时可能越界，为正也可能低于目标。',
  ],
  how3: [
    'The dashed line shows one attainable limiting case. It can overlap the nominal line. The low and high columns can use different sets at each sieve. Values are rounded for display. The report preserves exact numerators. Editing the inputs replaces your trial. Download before reloading.',
    '虚线来自同一组料堆，可实际达到。逐筛上下界可能分别来自不同组合。显示值有舍入，报告保留精确分子。应用新输入会替换试算配方。刷新前请下载。',
  ],
}
const colors = ['#265f59', '#679e8e', '#d89a42', '#a34d31', '#827493', '#537499']
function labels() {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en'
  document.title = 'SieveGuard · ' + t(...strings.tag)
  $('lang').textContent = t('简体中文', 'English')
  $('lang').lang = t('zh-Hans', 'en')
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(...strings[e.dataset.t])
  $('steps').setAttribute('aria-label', t(...strings.levels))
  $('table').setAttribute('aria-label', t(...strings.details))
  $('table').tabIndex = 0
  $('table').role = 'region'
  if (busy) $('status').textContent = t('Solving all drift counts…', '正在求解所有偏移档位…')
}
const fixed = (x, d = 4) => Number(x.toFixed(d)).toString()
const pct = (x) => fixed(x / (100 * p.units))
const pp = (x) => pct(x) + t(' pp', ' 个百分点')
const price = (x) => '$' + (x / (100 * p.units)).toFixed(4)
const icon = (x) => (x.shortfall ? '!' : '✓')
function plot(x) {
  const el = $('plot'),
    w = Math.max(250, Math.floor(el.clientWidth)),
    small = w < 470
  const h = small ? 226 : 276,
    left = small ? 32 : 40,
    right = w - 20
  const X = (i) => left + ((right - left) * i) / (p.mm.length - 1)
  const Y = (v) => h - 44 - ((h - 60) * v) / 10000
  const xy = (a, div = 1) => a.map((v, i) => X(i) + ',' + Y(v / div))
  const path = (a, color, dash = '') =>
    '<polyline points="' +
    xy(a, p.units).join(' ') +
    '" fill="none" stroke="' +
    color +
    '" stroke-width="2.6" stroke-linejoin="round" stroke-dasharray="' +
    dash +
    '"/>'
  let svg =
    '<svg role="img" aria-label="' +
    t(
      'Percent passing versus sieve opening. Values in Sieve checks.',
      '各筛孔通过率，数值见逐筛核对。',
    ) +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" fill="#536762" font-size="11.5">'
  for (let i = 0; i <= 100; i += 20) {
    const y = Y(i * 100)
    svg +=
      '<path d="M' +
      left +
      ' ' +
      y +
      ' H' +
      right +
      '" stroke="#dce4df"/><text x="' +
      (left - 6) +
      '" y="' +
      (y + 4) +
      '" text-anchor="end">' +
      i +
      (i === 100 ? '%' : '') +
      '</text>'
  }
  const j = x.witness.index
  svg +=
    '<polygon fill="#dceae0" stroke="#8eb79f" points="' +
    xy(p.min).concat(xy(p.max).reverse()).join(' ') +
    '"/>'
  svg += '<path d="M' + X(j) + ' 12 V' + (h - 44) + '" stroke="#b05a26" stroke-dasharray="3 4"/>'
  svg += path(x.nominal, '#006955') + path(x.witness.curve, '#c25720', '6 5')
  let last = -100
  p.mm.forEach((size, i) => {
    const cx = X(i),
      cy = Y(x.nominal[i] / p.units)
    svg +=
      '<circle cx="' +
      cx +
      '" cy="' +
      cy +
      '" r="3.5" stroke="#006955" stroke-width="2" fill="white"/>'
    if (i === p.mm.length - 1 || (cx - last > 42 && (right - cx >= 42 || i === 0))) {
      svg += '<text x="' + cx + '" y="' + (h - 25) + '" text-anchor="middle">' + size + '</text>'
      last = cx
    }
  })
  svg +=
    '<circle cx="' +
    X(j) +
    '" cy="' +
    Y(x.witness.curve[j] / p.units) +
    '" r="5.5" stroke="white" stroke-width="2" fill="#b44718"/>'
  el.innerHTML =
    svg +
    '<text x="' +
    w / 2 +
    '" y="' +
    (h - 4) +
    '" text-anchor="middle">' +
    t('Sieve opening (mm) · equal spacing', '筛孔（毫米）· 等距排列') +
    '</text></svg>'
}
function render() {
  const x = trial ? audit(p, trial, k) : answer.rows[k],
    w = x.witness,
    j = w.index
  const guard = p.guard * p.units,
    base = answer.rows[0]
  $('studio').hidden = false
  const example = format(p) === format(sample)
  $('kicker').textContent = example
    ? t('Basin quarry · synthetic example', '山谷采石场 · 模拟示例')
    : t('Custom blend · dry mass', '自定义配比 · 干质量')
  $('title').textContent = t('Blend analysis', '配比分析')
  $('steps').style.setProperty('--n', answer.rows.length)
  const choices = trial ? answer.rows.map((row) => audit(p, trial, row.k)) : answer.rows
  document.querySelector('[data-t="levels"]').textContent =
    (trial ? t('Trial · ', '试算 · ') : '') + t(...strings.levels)
  $('steps').replaceChildren(
    ...choices.map((r) => {
      const b = document.createElement('button')
      b.setAttribute('aria-pressed', r.k === k)
      b.id = 'level' + r.k
      const title =
        r.k === 0 ? t('No drift', '无偏移') : r.k + t(r.k === 1 ? ' pile' : ' piles', ' 个料堆')
      b.innerHTML =
        '<i aria-hidden="true" class="' +
        (r.shortfall ? 'bad' : '') +
        '">' +
        icon(r) +
        '</i><span>' +
        title +
        '</span><b>' +
        (r.shortfall ? t('Miss ', '缺 ') + pct(r.shortfall) : price(r.cost)) +
        '</b><small>' +
        (r.shortfall ? t(' pp', ' 点') : t(' /t', ' /吨')) +
        '</small>'
      b.setAttribute(
        'aria-label',
        title +
          ' ' +
          (r.shortfall
            ? t('short by ', '缺口 ') + pp(r.shortfall)
            : t('cost ', '成本 ') + price(r.cost)),
      )
      b.onclick = () => {
        k = r.k
        render()
        $(b.id).focus({ preventScroll: true })
      }
      return b
    }),
  )
  $('badge').className = x.shortfall ? 'bad' : ''
  $('badge').textContent = x.shortfall
    ? trial
      ? t('Trial misses target', '试算未达标')
      : t('No feasible mix', '无可行配方')
    : t('Meets target', '达到目标')
  plot(x)
  const name = (i) => (zh && example ? ['玄武岩', '碎石', '机制砂', '细砂'][i] : p.piles[i].name)
  const drift = w.piles.length
    ? w.piles.map(name).join(' + ') +
      t(w.side === 'min' ? ' at low' : ' at high', w.side === 'min' ? ' 取下界' : ' 取上界')
    : t('No change needed', '无需偏移')
  $('focus').innerHTML =
    '<b>' +
    p.mm[j] +
    ' mm · ' +
    drift +
    '</b><p>' +
    pct(w.curve[j]) +
    '% ' +
    t('passing', '通过') +
    ' · ' +
    (w.side === 'min' ? t('minimum ', '下限 ') : t('maximum ', '上限 ')) +
    fixed(p[w.side][j] / 100) +
    '% · ' +
    t('Margin ', '余量 ') +
    pp(x.margin) +
    '</p>'
  $('mixTitle').textContent = trial
    ? t('Your trial', '试算配方')
    : x.shortfall
      ? t('Closest mix', '最小缺口配方')
      : t('Lowest-cost mix', '最低成本配方')
  const composition = x.counts
    .map((v, i) => (v ? '<div style="flex:' + v + ';background:' + colors[i] + '"></div>' : ''))
    .join('')
  $('recipe').innerHTML =
    '<div class="caption">' +
    p.units +
    t(' equal units · Target margin ', ' 等份 · 目标余量 ') +
    pp(guard) +
    '</div><div class="stack">' +
    composition +
    '</div>' +
    x.counts
      .map(
        (v, i) =>
          '<div class="row"><span><i class="swatch" style="background:' +
          colors[i] +
          '"></i>' +
          name(i) +
          '</span><span><small>' +
          fixed((v * 100) / p.units, 2) +
          '%　</small><b>' +
          v +
          t(' units', ' 份') +
          '</b></span></div>',
      )
      .join('') +
    '<div class="cost">' +
    price(x.cost) +
    ' <small>' +
    t('per dry tonne', '每干吨') +
    '</small></div>'
  const ref = audit(p, base.counts, k)
  const banner = x.shortfall
    ? t('Short by ', '距目标还差 ') + pp(x.shortfall)
    : t('Buffer above target ', '超出目标 ') + pp(x.margin - guard)
  $('compare').innerHTML =
    '<b class="' +
    (x.shortfall ? 'bad' : '') +
    '">' +
    banner +
    '</b><p>' +
    (trial
      ? t('Solver margin ', '求解余量 ') + pp(answer.rows[k].margin)
      : (base.shortfall
          ? t('Closest no-drift mix', '无偏移最小缺口配方')
          : t('No-drift mix at this setting', '本档下无偏移配方')) +
        ' · ' +
        t('margin ', '余量 ') +
        pp(ref.margin)) +
    '</p>'
  if (trial) {
    const b = document.createElement('button')
    b.className = 'link'
    b.id = 'back'
    b.textContent = t('Return to solver', '返回求解方案')
    b.onclick = () => {
      trial = null
      render()
      $('manual').focus()
    }
    $('compare').append(b)
  }
  const head = [
    'mm',
    t('Limits %', '范围 %'),
    t('Nominal %', '标称 %'),
    t('Lowest %', '最低 %'),
    t('Highest %', '最高 %'),
    t('Case %', '临界情形 %'),
    t('Margin (pp)', '余量（点）'),
  ]
  const body = p.mm.map((mm, i) => {
    const slack = Math.min(
      p.min[i] ? x.low[i] - p.min[i] * p.units : Infinity,
      p.max[i] < 10000 ? p.max[i] * p.units - x.high[i] : Infinity,
    )
    return [
      mm,
      p.min[i] / 100 + ' – ' + p.max[i] / 100,
      ...[x.nominal, x.low, x.high, w.curve].map((a) => pct(a[i])),
      isFinite(slack) ? pct(slack) : '—',
    ]
  })
  $('table').innerHTML =
    '<table><thead><tr>' +
    head.map((v) => '<th scope="col">' + v + '</th>').join('') +
    '</tr></thead><tbody>' +
    body
      .map(
        (a, i) =>
          '<tr class="' +
          (i === j ? 'tight' : '') +
          '"><th scope="row">' +
          a[0] +
          '</th>' +
          a
            .slice(1)
            .map((v) => '<td>' + v + '</td>')
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  $('sheet').onclick = () =>
    download('sieves.csv', 'text/csv', [head, ...body].map((a) => a.join(',')).join('\n') + '\n')
  $('stats').textContent =
    answer.recipes.toLocaleString('en') +
    t(' possible blends · Computed locally', ' 种配方 · 本机计算')
}
function download(name, type, text) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function start(model) {
  busy = true
  $('studio').hidden = true
  $('edit').disabled = $('export').disabled = true
  labels()
  let worker
  function finish(result) {
    worker?.terminate()
    busy = false
    $('edit').disabled = false
    $('export').disabled = !result
    $('status').textContent = result
      ? ''
      : t('Solve failed. Reload to retry.', '求解失败，请刷新后重试。')
    if (result) {
      p = model
      answer = result
      trial = null
      k = Math.min(k, p.piles.length)
      render()
    }
  }
  try {
    worker = new Worker('./worker.mjs', { type: 'module' })
    worker.onmessage = (e) => finish(e.data.result)
    worker.onerror = () => finish(null)
    worker.postMessage(model)
  } catch {
    finish(null)
  }
}
$('lang').onclick = () => {
  zh = !zh
  labels()
  if (!busy && answer) render()
}
$('info').onclick = () => $('help').showModal()
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close()
$('export').onclick = () => download('blend.json', 'application/json', report(p, answer, k, trial))
$('manual').onclick = () => {
  $('cheap').textContent = answer.rows[0].shortfall
    ? t('Closest no-drift mix', '无偏移最小缺口配方')
    : t(...strings.cheap)
  $('inputs').innerHTML = p.piles
    .map(
      (b, i) =>
        '<label><span>' +
        b.name +
        ' (' +
        b.lo +
        '–' +
        b.hi +
        ')</span><input id="count' +
        i +
        '" type="number" min="' +
        b.lo +
        '" max="' +
        b.hi +
        '" step="1" required></label>',
    )
    .join('')
  fill(trial || answer.rows[k].counts)
  $('tester').showModal()
}
function fill(counts) {
  counts.forEach((v, i) => ($('count' + i).value = v))
  checkSum()
}
function checkSum() {
  const a = p.piles.map((b, i) => $('count' + i).valueAsNumber)
  const total = a.reduce((s, x) => s + x, 0)
  $('sum').textContent =
    t('Units ', '份数 ') + (Number.isFinite(total) ? total : '—') + ' / ' + p.units
  $('try').disabled =
    total !== p.units ||
    !p.piles.every((b, i) => Number.isInteger(a[i]) && a[i] >= b.lo && a[i] <= b.hi)
  return a
}
$('inputs').oninput = checkSum
$('cheap').onclick = () => fill(answer.rows[0].counts)
$('trial').onsubmit = (e) => {
  e.preventDefault()
  const a = checkSum()
  if ($('try').disabled) return
  trial = a
  $('tester').close()
  render()
}
function invalid(message) {
  const errors = {
    name: ['Remove commas from cell values.', '单元格内不能含逗号。'],
    scale: [
      'Over 5,000,000 mixes. Reduce units or narrow source bounds.',
      '配方超过五百万种，请减少总份数或收紧用量限制。',
    ],
    supply: ['Source bounds cannot supply this batch.', '各料堆用量范围无法凑成整批。'],
    number: ['Check decimal precision and remove symbols.', '请检查小数位数，删除额外符号。'],
    file: ['Use UTF-8 CSV under 32 KiB.', '请使用不超过 32 KiB 的 UTF-8 CSV。'],
    batch: ['Use 1–100 whole units and a 0–10 point margin.', '总份数 1–100，余量 0–10 个百分点。'],
    mm: ['Use 2–16 increasing openings up to 100 mm.', '请提供 2–16 个递增筛孔，不超过 100 毫米。'],
  }
  $('error').textContent = errors[message]
    ? t(...errors[message])
    : t('Check row or limits · ', '请检查数据行或范围 · ') + message
  $('preview').textContent = ''
  $('csv').disabled = $('apply').disabled = true
}
function preview() {
  try {
    const m = parse($('text').value)
    $('preview').textContent =
      validate(m)[0][m.units].toLocaleString('en') + t(' possible blends', ' 种配方')
    $('error').textContent = ''
    $('csv').disabled = $('apply').disabled = false
    return m
  } catch (e) {
    invalid(e.message)
  }
}
$('edit').onclick = () => {
  showInputs(p || sample)
  $('editor').showModal()
}
function showInputs(m) {
  $('text').value = format(m)
  $('toggle').textContent = t('Edit raw CSV', '编辑 CSV 文本')
  $('grid').hidden = false
  $('raw').hidden = true
  grid($('grid'), m, zh, (s) => {
    if (s === null) {
      invalid('name')
      return
    }
    $('text').value = s
    preview()
  })
  preview()
}
$('toggle').onclick = () => {
  if ($('grid').hidden) {
    const m = preview()
    if (m) showInputs(m)
  } else {
    if (
      $('error').textContent &&
      [...$('grid').querySelectorAll('input')].some((e) => e.value.includes(','))
    )
      return
    $('grid').hidden = true
    $('raw').hidden = false
    $('toggle').textContent = t('Open grid', '表格编辑')
    $('text').focus()
  }
}
$('text').oninput = preview
$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  try {
    if (file.size > 32768) throw Error()
    const s = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    $('text').value = s
    $('grid').hidden = true
    $('raw').hidden = false
    $('toggle').textContent = t('Open grid', '表格编辑')
    const m = preview()
    if (m) showInputs(m)
  } catch {
    invalid('file')
  }
}
$('reset').onclick = () => showInputs(sample)
$('csv').onclick = () => {
  const m = preview()
  if (m) download('blend.csv', 'text/csv', format(m))
}
$('apply').onclick = () => {
  const m = preview()
  if (m) {
    $('editor').close()
    start(m)
  }
}
new ResizeObserver(() => {
  if (answer && !busy) plot(trial ? audit(p, trial, k) : answer.rows[k])
}).observe($('plot'))
labels()
$('edit').disabled = $('export').disabled = true
try {
  const file = await fetch('./examples/basin.csv')
  if (!file.ok) throw Error()
  sample = parse(await file.text())
  start(sample)
} catch {
  $('status').textContent = t(
    'Cannot load the example. Serve the folder over HTTP.',
    '示例读取失败，请通过 HTTP 打开。',
  )
}

// Edit a validated CSV without touching its structure. A raw text view
// can add or remove entire sources and sieves.
export function grid(root, model, zh, change) {
  const t = (en, cn) => (zh ? cn : en)
  const inputs = []
  function cell(text, key, label = 'td') {
    const el = document.createElement(label)
    if (!key) el.textContent = text
    else {
      const input = document.createElement('input')
      input.value = text
      input.setAttribute('aria-label', key)
      input.autocomplete = 'off'
      if (!key.startsWith(t('Name', '名称'))) input.inputMode = 'decimal'
      el.append(input)
      inputs.push(input)
    }
    return el
  }
  function table(headers, rows) {
    const el = document.createElement('table')
    el.createTHead()
      .insertRow()
      .append(...headers.map((x) => cell(x, null, 'th')))
    const body = el.createTBody()
    for (const row of rows) body.insertRow().append(...row)
    const div = document.createElement('div')
    div.className = 'scroll'
    div.append(el)
    root.append(div)
  }
  root.replaceChildren()
  table(
    [t('Units', '总份数'), t('Margin (pp)', '目标余量（点）')],
    [[cell(model.units, t('Units', '总份数')), cell(model.guard / 100, t('Margin', '目标余量'))]],
  )
  const source = t('Pile ', '料堆 ')
  table(
    [
      t('Source', '料堆'),
      t('Name', '名称'),
      t('$/t', '单价'),
      t('Min units', '最少份数'),
      t('Max units', '最多份数'),
    ],
    model.piles.map((b, i) => [
      cell(i + 1),
      cell(b.name, t('Name ', '名称 ') + (i + 1)),
      cell(b.cost / 100, source + (i + 1) + ' $/t'),
      cell(b.lo, source + (i + 1) + ' min'),
      cell(b.hi, source + (i + 1) + ' max'),
    ]),
  )
  const size = model.mm.length
  const labels = [
    t('Min %', '下限 %'),
    t('Max %', '上限 %'),
    ...model.piles.flatMap((_, i) =>
      [t('low', '低'), t('nominal', '标称'), t('high', '高')].map((x) => i + 1 + ' · ' + x),
    ),
  ]
  const values = [model.min, model.max, ...model.piles.flatMap((b) => [b.low, b.nom, b.high])]
  table(
    [t('Passing %', '通过率 %'), ...model.mm.map((x) => x + ' mm')],
    values.map((a, i) => [
      cell(labels[i], null, 'th'),
      ...a.map((v, j) => cell(v / 100, labels[i] + ' ' + model.mm[j] + ' mm')),
    ]),
  )
  root.oninput = () => {
    const raw = inputs.map((e) => e.value.trim())
    if (raw.some((x) => x.includes(','))) {
      change(null)
      return
    }
    const [u, g] = raw.splice(0, 2)
    const rows = model.piles.map(() => ['pile', ...raw.splice(0, 4)])
    const curve = (k) => [k, ...raw.splice(0, size)]
    const output = [['batch', u, g], ['mm', ...model.mm], curve('min'), curve('max')]
    for (const row of rows) output.push(row, curve('low'), curve('nom'), curve('high'))
    change(output.map((x) => x.join(',')).join('\n') + '\n')
  }
}

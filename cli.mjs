import { readFileSync, statSync } from 'node:fs'
import { parse } from './model.mjs'
import { solve, report } from './solve.mjs'
function read(path) {
  const st = statSync(path)
  if (!st.isFile() || st.size > 131072) throw Error('file')
  return readFileSync(path, 'utf8')
}
try {
  const [cmd, input, arg, ...rest] = process.argv.slice(2)
  if (
    rest.length ||
    !(
      (cmd === 'demo' && input === undefined) ||
      (cmd === 'solve' && input && arg === undefined) ||
      (['check', 'verify'].includes(cmd) && input && arg)
    )
  )
    throw Error('usage')
  const p = parse(read(cmd === 'demo' ? new URL('./examples/basin.csv', import.meta.url) : input))
  const raw = cmd === 'verify' ? read(arg) : null
  const prior = raw !== null ? JSON.parse(raw) : null
  const counts =
    cmd === 'check'
      ? arg.split(',').map((v) => {
          if (!/^\d{1,3}$/.test(v)) throw Error('counts')
          return Number(v)
        })
      : (prior?.trial?.counts ?? null)
  const output = report(p, solve(p), prior?.k ?? 1, counts)
  if (cmd === 'verify') {
    if (raw !== output) throw Error('report mismatch')
    console.log('Exact report replay passed')
  } else process.stdout.write(output)
} catch (e) {
  console.error(e.message)
  console.error(
    'node cli.mjs demo | solve input.csv | check input.csv 39,8,29,24 | verify input.csv report.json',
  )
  process.exitCode = 1
}

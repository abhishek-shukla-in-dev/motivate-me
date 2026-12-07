// Runs every supabase/tests/*.sql script against a database and reports one line each.
//
//   node scripts/run-sql-tests.mjs            local stack (npx supabase start)
//   node scripts/run-sql-tests.mjs --remote   the linked project (each script rolls back)
//   node scripts/run-sql-tests.mjs a b        only scripts whose name contains "a" or "b"
//
// How each script ends:
//   "RESULTS: ..."  every check passed (the script raises it on purpose, then rolls back)
//   "FAIL: ..."     a check failed; the message says which
//   a clean finish  the script had no final RESULTS line and raised nothing: pass
//   anything else   an error such as a typo or a missing table: fail
// The exit code is non-zero if any script fails.

import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const testsDir = join(root, 'supabase', 'tests')

const args = process.argv.slice(2)
const remote = args.includes('--remote')
const filters = args.filter((a) => !a.startsWith('--'))

/** Decide how a finished script went from its exit code and output. */
export function judge(exitCode, output) {
  const results = output.match(/RESULTS:[^\n"\\]*/)
  if (results) {
    // A FAIL raised before the RESULTS line would stop the script, so RESULTS means all passed.
    return { ok: true, detail: results[0].replace(/^RESULTS:\s*/, '') }
  }
  const failure = output.match(/FAIL[ :][^\n"\\]*/)
  if (failure) return { ok: false, detail: failure[0].trim() }
  if (exitCode === 0) return { ok: true, detail: 'finished cleanly' }
  const dbError = output.match(/ERROR:\s+(.*?)(?:\\+n|\n|$)/)
  if (dbError) return { ok: false, detail: dbError[1].trim() }
  const lastLine = output.trim().split('\n').filter(Boolean).pop() ?? 'no output'
  return { ok: false, detail: lastLine }
}

function runScript(file) {
  const command = ['supabase', 'db', 'query', '-f', file]
  if (remote) command.push('--remote', '--yes')
  const run = spawnSync('npx', command, { cwd: root, encoding: 'utf8' })
  return judge(run.status ?? 1, `${run.stdout ?? ''}\n${run.stderr ?? ''}`)
}

function main() {
  const files = readdirSync(testsDir)
    .filter((name) => name.endsWith('.sql'))
    .filter((name) => filters.length === 0 || filters.some((f) => name.includes(f)))
    .sort()

  if (files.length === 0) {
    console.error('No SQL test scripts matched.')
    process.exit(1)
  }

  let failed = 0
  for (const name of files) {
    const { ok, detail } = runScript(join('supabase', 'tests', name))
    if (!ok) failed += 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`)
  }

  console.log(`\n${files.length - failed} of ${files.length} SQL scripts passed`)
  process.exit(failed === 0 ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()

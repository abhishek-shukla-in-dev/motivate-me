// Runs every supabase/tests/*.sql script against a database and reports one line each.
//
//   node scripts/run-sql-tests.mjs            local stack (npx supabase start), through psql
//   node scripts/run-sql-tests.mjs --remote   the linked project, through the Supabase CLI
//                                             (each script rolls back, so nothing is kept)
//   node scripts/run-sql-tests.mjs a b        only scripts whose name contains "a" or "b"
//
// How each script ends:
//   "RESULTS: ..."  every check passed (the script raises it on purpose, then rolls back)
//   "FAIL: ..."     a check failed; the message says which
//   a clean finish  the script had no final RESULTS line and raised nothing: pass
//   anything else   an error such as a typo or a missing table: fail
// The exit code is non-zero if any script fails.
//
// Why two ways in: the hosted API runs a whole multi-statement file, but "supabase db query"
// against the local stack sends it as one prepared statement, which Postgres refuses. psql
// has no such limit. Set SUPABASE_DB_URL if the local database is not on the default port.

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
  const jsonMessage = output.match(/"message":"((?:[^"\\]|\\.)*)"/)
  if (jsonMessage) return { ok: false, detail: jsonMessage[1].replace(/\\n/g, ' ').slice(0, 200) }
  const lastLine = output.trim().split('\n').filter(Boolean).pop() ?? 'no output'
  return { ok: false, detail: lastLine }
}

function runScript(file) {
  let run
  if (remote) {
    run = spawnSync('npx', ['supabase', 'db', 'query', '-f', file, '--remote', '--yes'], { cwd: root, encoding: 'utf8' })
  } else {
    const url = process.env.SUPABASE_DB_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
    run = spawnSync('psql', [url, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', file], { cwd: root, encoding: 'utf8' })
    if (run.error?.code === 'ENOENT') {
      return { ok: false, detail: 'psql is not installed. Install it, or run with --remote against the linked project.' }
    }
  }
  const output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`
  const verdict = judge(run.status ?? 1, output)
  // When nothing recognisable came back, show what the command printed so the cause is visible.
  if (!verdict.ok && !/FAIL[ :]/.test(verdict.detail)) {
    const lines = output.split('\n').filter((l) => l.trim() && !l.includes('npm warn'))
    verdict.raw = lines.slice(-25).join('\n')
  }
  return verdict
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
    const { ok, detail, raw } = runScript(join('supabase', 'tests', name))
    if (!ok) failed += 1
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${detail}`)
    if (raw) console.log(raw.replace(/^/gm, '    | '))
  }

  console.log(`\n${files.length - failed} of ${files.length} SQL scripts passed`)
  process.exit(failed === 0 ? 0 : 1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()

import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { childEnv, claudeArgs, codexArgs, resolveBin, runClaude, runCodex } from './cli-runners.js'

const line = (o) => JSON.stringify(o) + '\n'
const delta = (text) => line({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })
const result = (o) => line({ type: 'result', is_error: false, result: '', ...o })

// Fake spawn: records calls, emits `close` with a chosen code (or never).
function fakeSpawn({ stdout = [], stderr = [], code = 0, never = false, answer, throwErr } = {}) {
  const calls = []
  const spawn = (bin, args, opts) => {
    if (throwErr) throw throwErr
    const child = new EventEmitter()
    child.stdout = Readable.from(stdout)
    child.stderr = Readable.from(stderr)
    child.stdin = { writes: [], ended: false, write(d) { this.writes.push(String(d)); return true }, end(d) { if (d) this.write(d); this.ended = true } }
    child.killed = []
    child.kill = (sig) => { child.killed.push(sig); return true }
    const call = { bin, args, opts, child }
    calls.push(call)
    if (answer !== undefined) {
      const p = args[args.indexOf('--output-last-message') + 1]
      fs.writeFileSync(p, answer)
    }
    if (!never) setImmediate(() => setImmediate(() => child.emit('close', code)))
    return child
  }
  spawn.calls = calls
  return spawn
}

const collect = async (gen) => { const out = []; for await (const x of gen) out.push(x); return out }
const env = { CLAUDE_BIN: '/fake/claude', CODEX_BIN: '/fake/codex', ANTHROPIC_API_KEY: 'k', PATH: '' }

test('claudeArgs matches the spec and never uses --bare', () => {
  const args = claudeArgs('S')
  assert.deepEqual(args, ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--append-system-prompt', 'S', '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--strict-mcp-config',
    '--setting-sources', 'project', '--no-session-persistence', '--disable-slash-commands', '--max-turns', '10'])
  assert.ok(!args.includes('--bare'))
})

test('codexArgs matches the spec', () => {
  assert.deepEqual(codexArgs('S', '/t/answer.txt'), ['exec', '--sandbox', 'read-only',
    '--skip-git-repo-check', '--ephemeral', '--ignore-user-config', '--disable', 'shell_tool', '--disable', 'unified_exec',
    '-c', 'developer_instructions=S', '-c', 'approval_policy="never"', '--output-last-message', '/t/answer.txt', '-'])
})

test('a model and fast mode become CLI flags', () => {
  const claude = claudeArgs('S', { model: 'claude-opus-5-5', fast: true })
  assert.deepEqual(claude.slice(-4), ['--model', 'claude-opus-5-5', '--settings', '{"fastMode":true}'])
  assert.ok(!claudeArgs('S', { model: 'claude-haiku-5-5', fast: false }).includes('--settings'))

  const codex = codexArgs('S', '/t/answer.txt', { model: 'gpt-6.2-sol', fast: true })
  assert.deepEqual(codex.slice(-7), ['-m', 'gpt-6.2-sol', '-c', 'service_tier="priority"', '--output-last-message', '/t/answer.txt', '-'])
  assert.ok(!codexArgs('S', '/t/answer.txt', { model: 'gpt-6.2-sol' }).includes('service_tier="priority"'))
})

test('childEnv strips API keys', () => {
  assert.deepEqual(childEnv({ ANTHROPIC_API_KEY: 'x', OPENAI_API_KEY: 'y', ANTHROPIC_AUTH_TOKEN: 'z', GEMINI_API_KEY: 'g', HOME: '/h' }), { HOME: '/h' })
})

test('resolveBin order: env, PATH, ~/.local/bin, null', () => {
  const have = new Set()
  const exists = (p) => have.has(p)
  const home = '/home/u'
  assert.equal(resolveBin('claude', { env: { PATH: '/a:/b' }, exists, home }), null)
  have.add('/home/u/.local/bin/claude')
  assert.equal(resolveBin('claude', { env: { PATH: '/a:/b' }, exists, home }), '/home/u/.local/bin/claude')
  have.add('/b/claude')
  assert.equal(resolveBin('claude', { env: { PATH: '/a:/b' }, exists, home }), '/b/claude')
  assert.equal(resolveBin('claude', { env: { PATH: '/a:/b', CLAUDE_BIN: '/x/claude' }, exists, home }), '/x/claude')
  assert.equal(resolveBin('codex', { env: { PATH: '/a:/b', CLAUDE_BIN: '/x/claude' }, exists, home }), null)
})

test('runClaude yields deltas, writes prompt, uses clean env and temp cwd', async () => {
  const spawn = fakeSpawn({ stdout: [delta('Hel'), line({ type: 'assistant' }), delta('lo'), result({ result: 'Hello' })] })
  const out = await collect(runClaude({ system: 'S', prompt: 'P', spawn, env }))
  assert.deepEqual(out, ['Hel', 'lo'])
  const [{ bin, args, opts, child }] = spawn.calls
  assert.equal(bin, '/fake/claude')
  assert.deepEqual(args, claudeArgs('S'))
  assert.deepEqual(child.stdin.writes, ['P'])
  assert.ok(child.stdin.ended)
  assert.equal(opts.env.ANTHROPIC_API_KEY, undefined)
  assert.ok(path.basename(opts.cwd).startsWith('learn-anything-claude-'))
  assert.ok(!fs.existsSync(opts.cwd), 'temp dir removed')
})

test('runClaude surfaces result.is_error text', async () => {
  const spawn = fakeSpawn({ stdout: [result({ is_error: true, result: 'Usage limit reached' })], code: 1 })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env })), { message: 'Usage limit reached' })
})

test('runClaude falls back to stderr then generic message on failure', async () => {
  let spawn = fakeSpawn({ stderr: ['boom\n'], code: 2 })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env })), { message: 'boom' })
  spawn = fakeSpawn({ code: 2 })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env })), { message: 'Claude Code failed. Try again.' })
})

test('runClaude with no text rejects as empty', async () => {
  const spawn = fakeSpawn({ stdout: [result()] })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env })), { message: 'Claude returned an empty answer. Try again.' })
})

test('runCodex yields the answer file once', async () => {
  const spawn = fakeSpawn({ answer: 'The answer' })
  const out = await collect(runCodex({ system: 'S', prompt: 'P', spawn, env }))
  assert.deepEqual(out, ['The answer'])
  const [{ bin, opts, child }] = spawn.calls
  assert.equal(bin, '/fake/codex')
  assert.deepEqual(child.stdin.writes, ['P'])
  assert.ok(!fs.existsSync(opts.cwd))
})

test('runCodex empty answer and failures', async () => {
  let spawn = fakeSpawn({ answer: '  \n' })
  await assert.rejects(collect(runCodex({ system: 'S', prompt: 'P', spawn, env })), { message: 'Codex returned an empty answer. Try again.' })
  spawn = fakeSpawn({ stderr: ['warn\nnot logged in\n\n'], code: 1 })
  await assert.rejects(collect(runCodex({ system: 'S', prompt: 'P', spawn, env })), { message: 'not logged in' })
  spawn = fakeSpawn({ code: 1 })
  await assert.rejects(collect(runCodex({ system: 'S', prompt: 'P', spawn, env })),
    { message: "Codex failed. Check the server's Codex login and try again." })
})

test('abort mid-stream kills the child and finishes quietly', async () => {
  const spawn = fakeSpawn({ stdout: [delta('Hi')], never: true })
  const ac = new AbortController()
  const out = []
  for await (const t of runClaude({ system: 'S', prompt: 'P', spawn, env, signal: ac.signal })) {
    out.push(t)
    ac.abort()
  }
  assert.deepEqual(out, ['Hi'])
  assert.equal(spawn.calls[0].child.killed.length > 0, true)
  assert.ok(!fs.existsSync(spawn.calls[0].opts.cwd))
})

test('returning early kills the child', async () => {
  const spawn = fakeSpawn({ stdout: [delta('a'), delta('b')], never: true })
  for await (const t of runClaude({ system: 'S', prompt: 'P', spawn, env })) { assert.equal(t, 'a'); break }
  assert.equal(spawn.calls[0].child.killed.length > 0, true)
})

test('already-aborted signal never spawns', async () => {
  const spawn = fakeSpawn()
  const ac = new AbortController(); ac.abort()
  assert.deepEqual(await collect(runClaude({ system: 'S', prompt: 'P', spawn, env, signal: ac.signal })), [])
  assert.equal(spawn.calls.length, 0)
})

test('abort during setup (before spawn) never spawns and cleans up', async () => {
  const spawn = fakeSpawn({ stdout: [delta('x')] })
  const ac = new AbortController()
  const before = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('learn-anything-claude-'))
  const gen = runClaude({ system: 'S', prompt: 'P', spawn, env, signal: ac.signal })
  const first = gen.next()
  ac.abort()
  assert.deepEqual(await first, { value: undefined, done: true })
  assert.equal(spawn.calls.length, 0)
  const after = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('learn-anything-claude-'))
  assert.deepEqual(after, before)
})

test('missing binary and ENOENT give the not-installed copy', async () => {
  const enoent = Object.assign(new Error('spawn codex ENOENT'), { code: 'ENOENT' })
  await assert.rejects(collect(runCodex({ system: 'S', prompt: 'P', spawn: fakeSpawn({ throwErr: enoent }), env })),
    { message: "Codex isn't installed on the server." })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn: fakeSpawn(), env, resolve: () => null })),
    { message: "Claude Code isn't installed on the server." })
})

test('ENOENT emitted as a child error event is also handled', async () => {
  const spawn = (bin, args, opts) => {
    const child = fakeSpawn({ never: true })(bin, args, opts)
    setImmediate(() => child.emit('error', Object.assign(new Error('x'), { code: 'ENOENT' })))
    return child
  }
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env })), { message: "Claude Code isn't installed on the server." })
})

test('timeout kills the child and reports it', async () => {
  const spawn = fakeSpawn({ never: true })
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env, timeoutMs: 10 })), { message: 'Claude took too long to answer.' })
  assert.equal(spawn.calls[0].child.killed.length > 0, true)
  const cs = fakeSpawn({ never: true })
  await assert.rejects(collect(runCodex({ system: 'S', prompt: 'P', spawn: cs, env, timeoutMs: 10 })), { message: 'Codex took too long to answer.' })
})

test('no stray temp dirs left behind', () => {
  const stray = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('learn-anything-claude-') || n.startsWith('learn-anything-codex-'))
  assert.deepEqual(stray, [])
})

const textStart = line({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })

test('a later text block is separated from earlier text by a blank line', async () => {
  const spawn = fakeSpawn({ stdout: [textStart, delta('First.'), textStart, delta('Second.'), result({})] })
  const out = await collect(runClaude({ system: 'S', prompt: 'P', spawn, env }))
  assert.equal(out.join(''), 'First.\n\nSecond.')
})

test('the first text block gets no separator', async () => {
  const spawn = fakeSpawn({ stdout: [textStart, delta('Only.'), result({})] })
  assert.equal((await collect(runClaude({ system: 'S', prompt: 'P', spawn, env }))).join(''), 'Only.')
})

test('timeout finishes promptly even if stdout never ends', async () => {
  const spawn = (bin, args, opts) => {
    const child = new EventEmitter()
    child.stdout = new Readable({ read() {} })
    child.stderr = new Readable({ read() {} })
    child.stdin = { write() { return true }, end() {} }
    child.kill = () => true
    return child
  }
  const t0 = Date.now()
  await assert.rejects(collect(runClaude({ system: 'S', prompt: 'P', spawn, env, timeoutMs: 50 })),
    { message: 'Claude took too long to answer.' })
  assert.ok(Date.now() - t0 < 2000)
})

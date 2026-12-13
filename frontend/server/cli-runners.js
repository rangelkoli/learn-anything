import { spawn as nodeSpawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

const STRIPPED_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'GEMINI_API_KEY']

const LABELS = { claude: 'Claude', codex: 'Codex' }
const NOT_INSTALLED = {
  claude: "Claude Code isn't installed on the server.",
  codex: "Codex isn't installed on the server.",
}
const CLAUDE_FAILED = 'Claude Code failed. Try again.'
const CODEX_FAILED = "Codex failed. Check the server's Codex login and try again."

export function resolveBin(name, { env = process.env, exists = fs.existsSync, home = os.homedir() } = {}) {
  const fromEnv = env[`${name.toUpperCase()}_BIN`]
  if (fromEnv) return fromEnv
  for (const dir of (env.PATH || '').split(path.delimiter)) {
    if (dir && exists(path.join(dir, name))) return path.join(dir, name)
  }
  const local = path.join(home, '.local', 'bin', name)
  return exists(local) ? local : null
}

export function childEnv(env) {
  const copy = { ...env }
  for (const key of STRIPPED_ENV) delete copy[key]
  return copy
}

export function claudeArgs(system, { model, fast } = {}) {
  return [
    '-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--append-system-prompt', system,
    '--tools', 'WebSearch', '--allowedTools', 'WebSearch',
    '--strict-mcp-config', '--setting-sources', 'project',
    '--no-session-persistence', '--disable-slash-commands', '--max-turns', '10',
    ...(model ? ['--model', model] : []),
    // A one-shot run has no /fast; the setting is the only switch.
    ...(fast ? ['--settings', '{"fastMode":true}'] : []),
  ]
}

export function codexArgs(system, answerPath, { model, fast } = {}) {
  return [
    'exec',
    '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config',
    '--disable', 'shell_tool', '--disable', 'unified_exec',
    '-c', `developer_instructions=${system}`, '-c', 'approval_policy="never"',
    ...(model ? ['-m', model] : []),
    // Codex calls its fast tier "priority".
    ...(fast ? ['-c', 'service_tier="priority"'] : []),
    '--output-last-message', answerPath, '-',
  ]
}

const lastLine = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean).pop() || ''

/**
 * Shared spawn/timeout/abort/temp-dir handling for both runners.
 * `parseLine(line)` may return text to yield; `finalize({ code, stderr, dir })`
 * runs after a normal exit and may return text to yield or throw.
 */
async function* runCli({ name, args, prompt, signal, spawn, env, timeoutMs, resolve, parseLine, finalize }) {
  const label = LABELS[name]
  if (signal?.aborted) return
  const bin = (resolve || ((n) => resolveBin(n, { env })))(name)
  if (!bin) throw new Error(NOT_INSTALLED[name])

  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), `learn-anything-${name}-`))
  let child
  let timer
  let onAbort
  try {
    // An abort during mkdtemp never fires a listener attached later.
    if (signal?.aborted) return
    try {
      child = spawn(bin, args(dir), { cwd: dir, env: childEnv(env), stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (err) {
      if (err?.code === 'ENOENT') throw new Error(NOT_INSTALLED[name])
      throw err
    }

    let rl
    let timedOut = false
    let aborted = false
    let settle
    const exited = new Promise((r) => { settle = r })
    child.once('close', (code) => settle({ code }))
    child.once('error', (error) => settle({ error }))
    const kill = () => {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
      // A grandchild may hold the pipes open; end the read loop regardless.
      try { child.stdout?.destroy?.() } catch { /* ignore */ }
      try { child.stderr?.destroy?.() } catch { /* ignore */ }
      try { rl?.close() } catch { /* ignore */ }
    }
    timer = setTimeout(() => { timedOut = true; kill(); settle({}) }, timeoutMs)
    onAbort = () => { aborted = true; kill(); settle({}) }
    signal?.addEventListener('abort', onAbort, { once: true })

    let stderr = ''
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on('data', (d) => { stderr += d })
    child.stdin?.on?.('error', () => {})
    child.stdin.write(prompt)
    child.stdin.end()

    if (parseLine) {
      rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity })
      for await (const l of rl) {
        if (aborted || timedOut) break
        const text = parseLine(l)
        if (text) yield text
      }
    } else {
      child.stdout?.resume()
    }

    const { code, error } = await exited
    if (aborted || signal?.aborted) return
    if (timedOut) throw new Error(`${label} took too long to answer.`)
    if (error) {
      if (error.code === 'ENOENT') throw new Error(NOT_INSTALLED[name])
      throw error
    }
    const text = await finalize({ code, stderr: stderr.trim(), dir })
    if (text) yield text
  } finally {
    clearTimeout(timer)
    if (onAbort) signal?.removeEventListener('abort', onAbort)
    // No-op if the child already exited; covers early return of the generator.
    try { child?.kill('SIGKILL') } catch { /* already gone */ }
    await fs.promises.rm(dir, { recursive: true, force: true })
  }
}

export async function* runClaude({
  system, prompt, signal, model, fast, spawn = nodeSpawn, env = process.env, timeoutMs = 300_000, resolve,
}) {
  let sawText = false
  let yieldedText = false
  let final = null
  yield* runCli({
    name: 'claude', args: () => claudeArgs(system, { model, fast }), prompt, signal, spawn, env, timeoutMs, resolve,
    parseLine(l) {
      let ev
      try { ev = JSON.parse(l) } catch { return undefined }
      if (ev?.type === 'result') { final = ev; return undefined }
      if (ev?.type === 'stream_event' && ev.event?.type === 'content_block_start' && ev.event.content_block?.type === 'text' && yieldedText) {
        return '\n\n'
      }
      const d = ev?.type === 'stream_event' && ev.event?.type === 'content_block_delta' ? ev.event.delta : null
      if (d?.type === 'text_delta' && d.text) {
        if (d.text.trim()) sawText = true
        yieldedText = true
        return d.text
      }
      return undefined
    },
    finalize({ code, stderr }) {
      if (final?.is_error || code !== 0) {
        throw new Error((final?.result || '').trim() || stderr || CLAUDE_FAILED)
      }
      if (!sawText) throw new Error('Claude returned an empty answer. Try again.')
      return undefined
    },
  })
}

export async function* runCodex({
  system, prompt, signal, model, fast, spawn = nodeSpawn, env = process.env, timeoutMs = 300_000, resolve,
}) {
  yield* runCli({
    name: 'codex', args: (dir) => codexArgs(system, path.join(dir, 'answer.txt'), { model, fast }),
    prompt, signal, spawn, env, timeoutMs, resolve,
    async finalize({ code, stderr, dir }) {
      if (code !== 0) throw new Error(lastLine(stderr) || CODEX_FAILED)
      let answer = ''
      try { answer = await fs.promises.readFile(path.join(dir, 'answer.txt'), 'utf8') } catch { /* missing */ }
      if (!answer.trim()) throw new Error('Codex returned an empty answer. Try again.')
      return answer
    },
  })
}

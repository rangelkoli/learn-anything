import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { numbersIn, plan, plainMath } from './plan.mjs'
import { speak, voiceModel } from './gemini.mjs'

const run = path.join(import.meta.dirname, 'run.mjs')
const scenes = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, 'examples/octaves.json')),
)
const request = {
  topic: 'Octaves',
  question: 'What is an octave?',
  parts: ['A lesson'],
  resume: true,
}
const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-job-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
/** A failed job's folder: the plan and every voice clip are there, so nothing asks Gemini. */
function resumable(t, seconds) {
  const dir = tempDir(t)
  const save = (name, data) => fs.writeFileSync(path.join(dir, name), data)
  save('request.json', JSON.stringify(request))
  save('plan.json', JSON.stringify(scenes))
  save('script.json', JSON.stringify({ topic: 'Octaves', usage: [] }))
  for (const group of [[0], [1, 2], [3, 4], [5, 6]]) {
    const lines = group.flatMap((k) => scenes[k].lines)
    save(
      `voice-${group[0]}.json`,
      JSON.stringify({ lines, model: voiceModel, usage: {} }),
    )
    save(
      `voice-${group[0]}.raw`,
      Buffer.alloc(48000 * seconds * group.length, 1),
    )
  }
  return dir
}
function start(dir) {
  const { GEMINI_API_KEY, ...env } = process.env
  const child = spawn(process.execPath, [run, '--job', dir], { env })
  const result = { child, stdout: '', stderr: '' }
  child.stdout.on('data', (data) => (result.stdout += data))
  child.stderr.on('data', (data) => (result.stderr += data))
  result.closed = new Promise((resolve) => child.once('close', resolve))
  return result
}

test('a job reports its progress and leaves the video, its captions and its live scenes', async (t) => {
  const dir = resumable(t, 1)
  const job = start(dir)
  // stdin stays open the whole time, as the server leaves it.
  assert.equal(await job.closed, 0, job.stderr)
  const events = job.stdout.trim().split('\n').map(JSON.parse)
  assert.deepEqual(events.slice(0, 2), [
    { status: 'voice' },
    { status: 'playable' },
  ])
  assert.ok(events[2].seconds > 7 && events[2].seconds < 10)
  assert.ok(fs.statSync(path.join(dir, 'video.mp4')).size > 10000)
  assert.equal(
    fs.readFileSync(path.join(dir, 'captions.vtt'), 'utf8').split('-->').length,
    15,
  )
  const clips = JSON.parse(fs.readFileSync(path.join(dir, 'scenes.json')))
  assert.deepEqual(
    clips.map((clip) => clip.i),
    [0, 1, 2, 3, 4, 5, 6],
  )
  assert.equal(
    clips.reduce((sum, clip) => sum + clip.frames, 0) / 30,
    fs.statSync(path.join(dir, 'all.pcm')).size / 48000,
  )
})

test('a job stops when the server lets go of its stdin', async (t) => {
  const dir = resumable(t, 20)
  const job = start(dir)
  await new Promise((resolve) => job.child.stdout.once('data', resolve))
  job.child.stdin.end()
  assert.notEqual(await job.closed, 0)
  assert.equal(fs.existsSync(path.join(dir, 'video.mp4')), false)
})

test('a failed job ends with one sentence for the learner', async (t) => {
  const dir = tempDir(t)
  fs.writeFileSync(
    path.join(dir, 'request.json'),
    JSON.stringify({ ...request, resume: false }),
  )
  const job = start(dir)
  assert.equal(await job.closed, 2)
  assert.equal(
    job.stderr.trim().split('\n').at(-1),
    'GEMINI_API_KEY is not set on the server.',
  )
})

/** Answers every request to Gemini with the next of these, the last one over and over. */
function gemini(t, ...replies) {
  const prompts = []
  t.mock.method(console, 'error', () => {})
  t.mock.method(globalThis, 'fetch', async (_url, { body }) => {
    prompts.push(JSON.parse(body).contents[0].parts[0].text)
    const { status = 200, ...data } =
      replies[Math.min(prompts.length, replies.length) - 1]
    return Response.json(data, { status })
  })
  const key = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'test'
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = key
  })
  return prompts
}
const reply = (scenes) => ({
  candidates: [{ content: { parts: [{ text: JSON.stringify(scenes) }] } }],
})
const concept = {
  kind: 'concept',
  title: 'An idea',
  lines: Array(2).fill(
    'This line is long enough to fill its share of the lesson well.',
  ),
  notes: ['One', 'Two'],
  labels: ['Idea'],
  icons: [],
  focus: [0, 0],
}
const lesson = [
  ...Array(5).fill(concept),
  { ...concept, kind: 'flow', labels: ['First', 'Then'] },
  { ...concept, kind: 'compare', labels: ['This', 'That'] },
]

test("Gemini's limits reach the learner as a sentence", async (t) => {
  gemini(t, {
    status: 429,
    error: {
      status: 'RESOURCE_EXHAUSTED',
      message: 'Quota exceeded for metric',
      details: [{ retryDelay: '3600s' }],
    },
  })
  await assert.rejects(speak(['Hello']), {
    message: "Gemini's usage limit was reached. Try again later.",
  })
})

test('a plan that breaks a rule goes back to Gemini with the reason', async (t) => {
  const chart = {
    ...concept,
    kind: 'bars',
    labels: ['A', 'B'],
    values: [3, 99],
  }
  const prompts = gemini(
    t,
    reply([...lesson.slice(0, 6), chart]),
    reply(lesson),
  )
  const rows = await plan(tempDir(t), {
    topic: 'Tides',
    question: 'Why two tides?',
    previous: 'How does gravity work?',
    lesson: 'There are 2 tides and 3 causes.',
  })
  assert.equal(rows.length, 7)
  assert.match(prompts[0], /follow-up.*How does gravity work\?/s)
  assert.match(prompts[1], /Scene 7 charts 99, which is not in the lesson/)
})

test('a lesson that stays short is still used, one that cannot be drawn is not', async (t) => {
  const dir = tempDir(t)
  const short = lesson.map((scene) => ({ ...scene, lines: ['Short.', 'Too.'] }))
  gemini(t, reply(short))
  assert.equal((await plan(dir, { topic: 'Tides' })).length, 7)
  t.mock.restoreAll()
  gemini(t, reply(lesson.slice(1)))
  await assert.rejects(plan(dir, { topic: 'Tides' }), {
    message: "Gemini couldn't turn this answer into a video. Try again.",
  })
})

test('everyday LaTeX becomes plain text', () => {
  for (const [latex, plain] of [
    ['F = G\\frac{Mm}{r^2}', 'F = G Mm / r²'],
    [
      'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      'x = (-b ± √(b² - 4ac)) / 2a',
    ],
    ['a^{2} + b^2 = c^2', 'a² + b² = c²'],
    ['\\int x', '\\int x'],
  ])
    assert.equal(plainMath(latex), plain)
})

test('a chart may plot the amounts in a lesson, not its dates', () => {
  const lesson =
    'On 28 July 1914 and August 4th, 1,200,000 men and -3.5 degrees, 1914-1918.'
  assert.deepEqual([...numbersIn(lesson)], [1914, 1200000, -3.5, 1918])
})

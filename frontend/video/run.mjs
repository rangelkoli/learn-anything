import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import * as icons from 'lucide'
import wawoff from 'wawoff2'
import { createCanvas, GlobalFonts, Path2D } from '@napi-rs/canvas'
import { draw } from './board.js'
import { plan, validate } from './plan.mjs'
import { speak, usage, voiceModel, scriptModel, VideoError } from './gemini.mjs'
const run = promisify(execFile),
  start = performance.now(),
  times = {},
  mark = (k) => {
    times[k] = +(0.001 * (performance.now() - start)).toFixed(3)
    if (!job) console.log(k, times[k])
  }
const [name, argument, ...options] = process.argv.slice(2)
// The server runs `--job <dir>`: it reads JSON lines from stdout and, on failure, the last line of stderr.
const job = name === '--job'
if (job) followServer()
if (!argument || (!job && !/^[-a-zA-Z0-9_]+$/.test(name)))
  throw Error(
    'Usage: node run.mjs run-name "Topic" [--lesson file] [--preview] or run-name --resume or --job dir',
  )
const report = (event) => job && console.log(JSON.stringify(event))
function followServer() {
  // Exit code 2 means the last line was written for the learner. A crash of Node's own leaves another code.
  process.on('uncaughtException', (error) => {
    console.error(error)
    console.error(
      error instanceof VideoError
        ? error.message
        : "The video couldn't be made. Try again.",
    )
    process.exit(2)
  })
  // The server holds stdin open. When it dies this must stop too, with any ffmpeg it started, because a
  // retry will use the same folder. The server makes this process a group leader; by hand it may not be one.
  process.stdin.resume().on('end', () => {
    try {
      process.kill(-process.pid, 'SIGKILL')
    } catch {
      process.exit(1)
    }
  })
  process.stdin.unref?.()
}
const resume = argument === '--resume'
const preview = options.includes('--preview')
const storyboard = options.includes('--storyboard')
  ? validate(
      JSON.parse(
        fs.readFileSync(options[options.indexOf('--storyboard') + 1], 'utf8'),
      ),
    )
  : null
const lesson = options.includes('--lesson')
  ? fs.readFileSync(options[options.indexOf('--lesson') + 1], 'utf8')
  : ''
process.chdir(import.meta.dirname)
const dir = job ? argument : path.resolve('runs.local', name)
if (!job) {
  fs.mkdirSync('runs.local', { recursive: true })
  if (!resume) fs.mkdirSync(dir)
}
const read = (name) => JSON.parse(fs.readFileSync(dir + '/' + name))
// Renamed into place, so a reader or a later resume never meets half a file.
const write = (name, data) => {
  fs.writeFileSync(dir + '/' + name + '.new', data)
  fs.renameSync(dir + '/' + name + '.new', dir + '/' + name)
}
const env = { ...process.env }
delete env.GEMINI_API_KEY
if (storyboard && !resume) {
  write('plan.json', JSON.stringify(storyboard, null, 2))
  write(
    'script.json',
    JSON.stringify({ topic: argument, usage: [], source: 'storyboard' }),
  )
}
async function planJob() {
  const { topic, question, parts, previous, resume } = read('request.json')
  // script.json is written last, so with it there the plan is whole.
  if (resume && fs.existsSync(dir + '/script.json'))
    return validate(read('plan.json'))
  report({ status: 'script' })
  return plan(dir, { topic, question, previous, lesson: parts.join('\n\n') })
}
const rows = job
  ? await planJob()
  : resume || storyboard
    ? validate(read('plan.json'))
    : await plan(dir, { topic: argument, lesson })
report({ status: 'voice' })
const scriptInfo = read('script.json')
const topic = scriptInfo.topic
const shapes = rows.map((s) =>
  s.labels.map((_, j) => {
    const glyph = Object.hasOwn(icons, s.icons[j]) ? icons[s.icons[j]] : null
    return Array.isArray(glyph) ? glyph : null
  }),
)
mark('plan')
const font = fs.readFileSync(
  'node_modules/@fontsource-variable/shantell-sans/files/shantell-sans-latin-wght-normal.woff2',
)
GlobalFonts.register(
  Buffer.from(await wawoff.decompress(font)),
  'Shantell Sans Variable',
)
const scene = (i) => ({
  ...rows[i],
  topic,
  count: rows.length,
  i,
  shapes: shapes[i],
})
if (!job) {
  const sheet = createCanvas(960, 270 * rows.length),
    ctx = sheet.getContext('2d')
  ctx.scale(0.375, 0.375)
  rows.forEach((_, i) =>
    [0, 1].forEach((b) => {
      ctx.save()
      ctx.translate(1280 * b, 720 * i)
      draw(ctx, { ...scene(i), cut: 30 }, 20 + 30 * b, Path2D)
      ctx.restore()
    }),
  )
  write('sheet.jpg', sheet.toBuffer('image/jpeg', 90))
  if (preview) {
    console.log(dir + '/sheet.jpg')
    process.exit(0)
  }
  write(
    'player.html',
    fs
      .readFileSync('player.html', 'utf8')
      .replace('/*DRAW*/', () =>
        fs
          .readFileSync('board.js', 'utf8')
          .replace('export function', 'function'),
      ),
  )
  write('board.woff2', font)
}
const clips = [],
  pcm = [],
  jobs = [],
  ff = (args) =>
    run('ffmpeg', ['-y', '-v', 'error', ...args], { cwd: dir, env })
let playable = false
/** Makes the scenes from the first one on that have sound known to whoever is watching. */
function publish() {
  let n = 0
  while (clips[n]) n++
  const scenes = JSON.stringify(clips.slice(0, n))
  write('scenes.json', scenes)
  // The offline player runs from a file, where a page cannot fetch JSON.
  if (!job) write('state.js', 'window.state=' + scenes)
  if (n && !playable) {
    playable = true
    report({ status: 'playable' })
  }
}
publish()
function split(buf, lines, margin = 2) {
  const n = buf.length / 1600,
    target = (n * lines[0].length) / lines.join('').length
  let best = Infinity,
    cut = Math.round(target)
  for (
    let f = Math.ceil(Math.max(n * 0.2, target - n * 0.18));
    f < Math.min(n * 0.8, target + n * 0.18);
    f++
  ) {
    let sum = 0
    for (let k = (f - margin) * 1600; k < (f + margin) * 1600; k += 16)
      sum += Math.abs(buf.readInt16LE(k))
    const loss = Math.log(1 + sum / 400) + (Math.abs(f - target) / n) * 6
    if (loss < best) {
      best = loss
      cut = f
    }
  }
  return cut
}
async function encode(s) {
  const canvas = createCanvas(1280, 720),
    c = canvas.getContext('2d'),
    base = String(s.i)
  const parts = []
  let image
  for (let f = 0; f < s.frames; f++) {
    if ((f < s.cut ? f : f - s.cut) <= 18) {
      draw(c, s, f, Path2D)
      image = canvas.toBuffer('image/jpeg', 94)
    }
    parts.push(image)
  }
  write(base + '.mjpg', Buffer.concat(parts))
  mark('draw ' + base)
  await ff([
    '-f',
    'mjpeg',
    '-framerate',
    '30',
    '-i',
    base + '.mjpg',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '17',
    '-pix_fmt',
    'yuv420p',
    base + '.mp4',
  ])
  fs.unlinkSync(dir + '/' + base + '.mjpg')
  mark('encode ' + base)
}
function publishClip(i, buf, knownCut) {
  const { lines } = rows[i]
  const frames = Math.ceil(buf.length / 1600) + 6,
    cut = knownCut ?? split(buf, lines)
  const body = Buffer.alloc(frames * 1600)
  buf.copy(body)
  pcm[i] = body
  const wav = Buffer.from(
    '524946460000000057415645666d74201000000001000100c05d000080bb0000020010006461746100000000',
    'hex',
  )
  wav.writeUInt32LE(body.length + 36, 4)
  wav.writeUInt32LE(body.length, 40)
  write(i + '.wav', Buffer.concat([wav, body]))
  clips[i] = { ...scene(i), cut, frames }
  publish()
  mark('playable ' + i)
  jobs.push(encode(clips[i]).catch((error) => ({ error })))
}
const groups = [[0], [1, 2], [3, 4], [5, 6]]
let cursor = 0
async function worker() {
  while (cursor < groups.length) {
    const group = groups[cursor++],
      i = group[0],
      j = group[1]
    const lines = group.flatMap((k) => rows[k].lines)
    const name = 'voice-' + i
    let data
    const saved =
      fs.existsSync(dir + '/' + name + '.json') && read(name + '.json')
    if (
      saved &&
      saved.model === voiceModel &&
      JSON.stringify(lines) === JSON.stringify(saved.lines)
    ) {
      data = fs.readFileSync(dir + '/' + name + '.raw')
      mark('reused ' + i)
    } else {
      data = await speak(lines)
      write(name + '.raw', data)
      write(
        name + '.json',
        JSON.stringify({ lines, model: voiceModel, usage: usage.at(-1) }),
      )
      mark('audio ' + i)
    }
    if (j === undefined) publishClip(i, data)
    else {
      const boundary =
        1600 *
        split(data, [lines.slice(0, 2).join(' '), lines.slice(2).join(' ')], 6)
      publishClip(i, data.subarray(0, boundary))
      publishClip(j, data.subarray(boundary))
    }
  }
}
const results = await Promise.allSettled(Array.from({ length: 3 }, worker))
for (const job of await Promise.all(jobs)) if (job?.error) throw job.error
for (const result of results)
  if (result.status === 'rejected') throw result.reason

write('list.txt', rows.map((_, i) => 'file ' + i + '.mp4').join('\n'))
write('all.pcm', Buffer.concat(pcm))
let total = 0
const lengths = [],
  cues = [],
  stamp = (f) =>
    new Date(Math.round((f * 1000) / 30)).toISOString().slice(11, 23)
for (const s of clips)
  for (const [j, n] of [s.cut, s.frames - s.cut].entries()) {
    lengths.push(n)
    // At the top of the picture: the notes are at the bottom.
    cues.push(
      stamp(total) + ' --> ' + stamp(total + n) + ' line:0\n' + s.lines[j],
    )
    total += n
  }
write('captions.vtt', 'WEBVTT\n\n' + cues.join('\n\n') + '\n')
await ff([
  '-f',
  'concat',
  '-i',
  'list.txt',
  '-f',
  's16le',
  '-ar',
  '24000',
  '-ac',
  '1',
  '-i',
  'all.pcm',
  '-map',
  '0:v',
  '-map',
  '1:a',
  '-c:v',
  'copy',
  '-c:a',
  'aac',
  '-movflags',
  '+faststart',
  'video.mp4',
])
mark('ready')
const calls = [
  ...scriptInfo.usage,
  ...groups.map(([i]) => read('voice-' + i + '.json').usage),
]
write(
  'report.json',
  JSON.stringify(
    { times, total, lengths, resume, scriptModel, voiceModel, calls },
    null,
    2,
  ),
)
report({ seconds: Math.round(total / 3) / 10 })

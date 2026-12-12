import fs from 'node:fs'
const { calls } = JSON.parse(fs.readFileSync(process.argv[2] + '/report.json'))
let script = 0,
  voice = 0
for (const c of calls) {
  const input = c.promptTokenCount,
    output = c.totalTokenCount - input
  if (c.model === 'gemini-3.1-flash-lite')
    script += (input * 0.25 + output * 1.5) / 1e6
  else if (c.model === 'gemini-3.8-flash-tts')
    voice += (input * 0.5 + output * 9) / 1e6
  else throw Error('Unknown price for ' + c.model)
}
console.log({
  script,
  voice,
  december2026: script + voice,
  january2027: script + 2 * voice,
})

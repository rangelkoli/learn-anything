import { execFileSync } from 'node:child_process'
export const scriptModel = 'gemini-3.1-flash-lite'
export const voiceModel = process.env.TTS_MODEL || 'gemini-3.8-flash-tts'
export const usage = []
async function request(model, text, generationConfig) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw Error('Missing GEMINI_API_KEY')
  for (let n = 0; n < 3; n++) {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) +
        ':generateContent',
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(90000),
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig,
        }),
      },
    )
    const data = await res.json()
    if (res.ok) {
      usage.push({ model, ...data.usageMetadata })
      return data.candidates?.[0]?.content?.parts ?? []
    }
    const delay =
      parseFloat(data.error?.details?.find((d) => d.retryDelay)?.retryDelay) ||
      5 * (n + 1)
    if (![429, 500, 503].includes(res.status) || delay > 65 || n === 2)
      throw Error(
        model +
          ' ' +
          res.status +
          ' ' +
          data.error?.status +
          ' retry delay ' +
          delay +
          's',
      )
    console.log('Retry in', delay + 1)
    await new Promise((r) => setTimeout(r, 1000 * (1 + delay)))
  }
}
export async function script(prompt, schema) {
  const parts = await request(scriptModel, prompt, {
    responseMimeType: 'application/json',
    responseSchema: schema,
  })
  return JSON.parse(
    parts
      .filter((p) => !p.thought)
      .map((p) => p.text)
      .join(''),
  )
}
export async function speak(lines) {
  const text = lines
    .map((line, i) => (i > 0 && i % 2 === 0 ? '\n' : '') + line)
    .join('\n')
  const parts = await request(voiceModel, text, {
    responseModalities: ['AUDIO'],
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
    },
  })
  const audio = parts.find((p) => p.inlineData)?.inlineData
  if (
    audio?.mimeType !== 'audio/wav' &&
    !audio?.mimeType.includes('rate=24000')
  )
    throw Error('Unexpected audio ' + audio?.mimeType)
  const bytes = Buffer.from(audio.data, 'base64')
  const pcm =
    audio.mimeType === 'audio/wav'
      ? execFileSync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-f',
            'wav',
            '-i',
            'pipe:0',
            '-ar',
            '24000',
            '-ac',
            '1',
            '-f',
            's16le',
            'pipe:1',
          ],
          { input: bytes, maxBuffer: 7000000, env: { PATH: process.env.PATH } },
        )
      : bytes
  if (pcm.length < 48000 || pcm.length > 48000 * 120 || pcm.length % 2)
    throw Error('Invalid clip length')
  return pcm
}

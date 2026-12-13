import { execFileSync } from 'node:child_process'
export const scriptModel = 'gemini-3.1-flash-lite'
export const voiceModel = process.env.TTS_MODEL || 'gemini-3.8-flash-tts'
export const usage = []
/** Its message is a sentence the learner can read. The technical reason is its cause. */
export class VideoError extends Error {}
const explain = (status, reason) =>
  status === 429
    ? "Gemini's usage limit was reached. Try again later."
    : [401, 403].includes(status) || /api key/i.test(reason)
      ? "Gemini didn't accept the server's GEMINI_API_KEY."
      : status === 0
        ? "Gemini couldn't be reached. Check the internet connection and try again."
        : status >= 500
          ? 'Gemini is too busy right now. Try again in a few minutes.'
          : "Gemini couldn't make this video. Try again."
async function request(model, text, generationConfig) {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new VideoError('GEMINI_API_KEY is not set on the server.')
  for (let n = 0; ; n++) {
    let status = 0,
      data = {},
      reason
    try {
      const res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) +
          ':generateContent',
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': key,
            'content-type': 'application/json',
          },
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            contents: [{ parts: [{ text }] }],
            generationConfig,
          }),
        },
      )
      data = await res.json()
      status = res.status
      if (res.ok) {
        usage.push({ model, ...data.usageMetadata })
        return data.candidates?.[0]?.content?.parts ?? []
      }
      reason = data.error?.status + ' ' + data.error?.message
    } catch (error) {
      reason = String(error.cause ?? error)
    }
    const delay =
      parseFloat(data.error?.details?.find((d) => d.retryDelay)?.retryDelay) ||
      5 * (n + 1)
    if ((![0, 429].includes(status) && status < 500) || delay > 65 || n === 2)
      throw new VideoError(explain(status, reason), {
        cause: Error(
          model + ' ' + status + ' ' + reason + ' retry delay ' + delay + 's',
        ),
      })
    // Not stdout: in job mode that carries the progress lines.
    console.error('Retry in', delay + 1)
    await new Promise((r) => setTimeout(r, 1000 * (1 + delay)))
  }
}
export async function script(prompt, schema) {
  const parts = await request(scriptModel, prompt, {
    responseMimeType: 'application/json',
    responseSchema: schema,
  })
  return parts
    .filter((p) => !p.thought)
    .map((p) => p.text)
    .join('')
}
export async function speak(lines) {
  const text = lines
    .map((line, i) => (i > 0 && i % 2 === 0 ? '\n' : '') + line)
    .join('\n')
  for (let n = 0; ; n++) {
    const parts = await request(voiceModel, text, {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
      },
    })
    try {
      return decode(parts)
    } catch (cause) {
      if (n === 1)
        throw new VideoError("Gemini's voice didn't come through. Try again.", {
          cause,
        })
      console.error('Retry voice', cause.message)
    }
  }
}
function decode(parts) {
  const audio = parts.find((p) => p.inlineData)?.inlineData
  if (
    audio?.mimeType !== 'audio/wav' &&
    !audio?.mimeType?.includes('rate=24000')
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

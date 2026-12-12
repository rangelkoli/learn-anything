import { z } from "zod"

export const DIAGRAM_SIZE = 440
export const DIAGRAM_CENTER = DIAGRAM_SIZE / 2
export const DIAGRAM_RADIUS = 148

export const diagramPartSchema = z.object({
  label: z.string(),
  summary: z.string(),
  details: z.string(),
  linksTo: z.array(z.string()).optional(),
})

export const explorableDiagramSchema = z.object({
  title: z.string(),
  parts: z.array(diagramPartSchema).min(2).max(10),
})

export function buildDiagramModel(parts = []) {
  const count = parts.length
  const spots = parts.map((_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count
    const x = DIAGRAM_CENTER + DIAGRAM_RADIUS * Math.cos(angle)
    const y = DIAGRAM_CENTER + DIAGRAM_RADIUS * Math.sin(angle)
    return {
      index,
      angle,
      x,
      y,
      xPct: (x / DIAGRAM_SIZE) * 100,
      yPct: (y / DIAGRAM_SIZE) * 100,
    }
  })

  const indexByLabel = new Map()
  for (let i = 0; i < count; i++) {
    const key = parts[i]?.label?.trim().toLowerCase()
    if (key && !indexByLabel.has(key)) {
      indexByLabel.set(key, i)
    }
  }

  const seenLinks = new Set()
  const links = []
  for (let from = 0; from < count; from++) {
    const targets = parts[from]?.linksTo
    if (!Array.isArray(targets)) continue
    for (const rawTarget of targets) {
      if (typeof rawTarget !== "string") continue
      const to = indexByLabel.get(rawTarget.trim().toLowerCase())
      if (to === undefined || to === from) continue
      const edgeKey = `${from}->${to}`
      if (seenLinks.has(edgeKey)) continue
      seenLinks.add(edgeKey)
      links.push({ from, to })
    }
  }

  function linkedIndices(activeIndex) {
    const connected = new Set()
    if (!Number.isInteger(activeIndex) || activeIndex < 0 || activeIndex >= count) {
      return connected
    }
    for (const link of links) {
      if (link.from === activeIndex) connected.add(link.to)
      if (link.to === activeIndex) connected.add(link.from)
    }
    return connected
  }

  return { spots, links, linkedIndices }
}

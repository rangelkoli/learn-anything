import { useLayoutEffect, useMemo, useRef } from 'react'
import { cn } from 'cn'
import { readPicture } from '@/lib/picture'
import { paints, sanitizeLayer } from '@/lib/sanitize-picture'

// The motion rules are in a cascade layer because important rules there win over important ones in a picture.
// The fade is left out of the pause: a layer paused at its first frame would stay invisible.
const CANVAS = `<style>
:host { display: block }
svg { display: block; width: 100%; font-family: var(--font-marker) }
@media (prefers-reduced-motion: no-preference) {
  svg > [data-fresh] { animation: picture-appear 0.6s 0.4s ease-out both }
}
@layer motion {
  :host([data-paused]) :not(svg > g) { animation-play-state: paused !important }
  @media (prefers-reduced-motion: reduce) {
    :host, *, ::before, ::after { animation: none !important; transition: none !important }
  }
}
@keyframes picture-appear { from { opacity: 0 } }
</style><svg viewBox="0 0 640 480"></svg>`

function openCanvas(host) {
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = CANVAS
  return root
}

// The SVG each layer on the page was made from.
const sources = new WeakMap()

function layerElement({ svg, content }) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  element.append(document.importNode(content, true))
  sources.set(element, svg)
  return element
}

/**
 * A picture the model drew itself, in a shadow root so that its CSS stays inside it. It shows what the
 * first `shown` parts drew, and moves only while it is `active`.
 */
export function Picture({ lines, shown, active, freshStep }) {
  const host = useRef(null)
  const source = JSON.stringify(lines)
  const layers = useMemo(
    () => readPicture(JSON.parse(source)).map((layer) => ({ ...layer, content: sanitizeLayer(layer.svg) })),
    [source],
  )
  const visible = layers.filter(({ at }) => at <= shown)

  useLayoutEffect(() => {
    if (!host.current) return
    const canvas = (host.current.shadowRoot ?? openCanvas(host.current)).querySelector('svg')
    // A layer that is already there is left alone, because drawing it again would start its motion over.
    const changed = visible.findIndex(({ svg }, index) => sources.get(canvas.children[index]) !== svg)
    const kept = changed === -1 ? visible.length : changed
    while (canvas.children.length > kept) canvas.lastChild.remove()
    canvas.append(...visible.slice(kept).map(layerElement))
    visible.forEach(({ at }, index) => canvas.children[index].toggleAttribute('data-fresh', at === freshStep))
  })

  if (!visible.some(({ content }) => paints(content))) return null
  return (
    <div role="img" aria-label={visible.at(-1).desc || 'Picture'} className={cn('board-picture board-ink', !active && 'is-faded')}>
      <div ref={host} data-paused={active ? undefined : ''} />
    </div>
  )
}

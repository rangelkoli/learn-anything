import { useId, useMemo, useState } from "react"
import { useGenerativeUIAccessibility } from "@copilotkit/react-core/v2/generative-ui"
import { Button } from "@/components/ui/button"
import { renderInlineMath } from "@/lib/markdown"
import {
  DIAGRAM_CENTER,
  DIAGRAM_RADIUS,
  DIAGRAM_SIZE,
  buildDiagramModel,
} from "@/lib/explorable-diagram-schema"

function buildArrowPath(fromSpot, toSpot, hasReverse) {
  const dx = toSpot.x - fromSpot.x
  const dy = toSpot.y - fromSpot.y
  const len = Math.hypot(dx, dy)
  if (len < 1) return ""

  const ux = dx / len
  const uy = dy / len
  const pad = Math.min(34, len * 0.28)
  const sx = fromSpot.x + ux * pad
  const sy = fromSpot.y + uy * pad
  const ex = toSpot.x - ux * pad
  const ey = toSpot.y - uy * pad
  const mx = (sx + ex) / 2
  const my = (sy + ey) / 2

  // Bow arrows past the center label when opposite nodes connect or links run both ways.
  const distToCenter = Math.hypot(mx - DIAGRAM_CENTER, my - DIAGRAM_CENTER)
  const offset = hasReverse || distToCenter < 56 ? 26 : 14
  const cx = mx - uy * offset
  const cy = my + ux * offset
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`
}

export function ExplorableDiagram({ title, parts = [] }) {
  const a11y = useGenerativeUIAccessibility()
  const markerBaseId = useId()
  const idleMarkerId = `${markerBaseId}-idle`
  const activeMarkerId = `${markerBaseId}-active`
  const [activeIndex, setActiveIndex] = useState(0)

  const safeIndex = parts.length > 0 ? Math.min(activeIndex, parts.length - 1) : -1
  const { spots, links, linkedIndices } = useMemo(() => buildDiagramModel(parts), [parts])
  const connected = linkedIndices(safeIndex)
  const activePart = safeIndex >= 0 ? parts[safeIndex] : null

  const linkSet = useMemo(() => new Set(links.map((l) => `${l.from}->${l.to}`)), [links])
  const outgoing = useMemo(
    () => (safeIndex < 0 ? [] : links.filter((l) => l.from === safeIndex).map((l) => l.to)),
    [links, safeIndex],
  )
  const incoming = useMemo(
    () => (safeIndex < 0 ? [] : links.filter((l) => l.to === safeIndex).map((l) => l.from)),
    [links, safeIndex],
  )

  return (
    <figure
      {...a11y}
      className="my-2 flex flex-col gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-xs"
    >
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{renderInlineMath(title)}</span>
        {parts.length > 0 && (
          <span className="text-xs text-muted-foreground">Click a part to explore</span>
        )}
      </figcaption>

      {parts.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Building diagram…</p>
      ) : (
        <>
          <div className="relative mx-auto aspect-square w-full max-w-[440px]">
            <svg
              viewBox={`0 0 ${DIAGRAM_SIZE} ${DIAGRAM_SIZE}`}
              className="pointer-events-none absolute inset-0 size-full"
              aria-hidden="true"
            >
              <defs>
                <marker
                  id={idleMarkerId}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--muted-foreground)" fillOpacity="0.45" />
                </marker>
                <marker
                  id={activeMarkerId}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--primary)" />
                </marker>
              </defs>

              <circle
                cx={DIAGRAM_CENTER}
                cy={DIAGRAM_CENTER}
                r={DIAGRAM_RADIUS}
                fill="none"
                stroke="var(--border)"
                strokeDasharray="4 4"
              />

              {spots.map((spot) => (
                <line
                  key={`spoke-${spot.index}`}
                  x1={DIAGRAM_CENTER}
                  y1={DIAGRAM_CENTER}
                  x2={spot.x}
                  y2={spot.y}
                  stroke="var(--border)"
                  strokeOpacity="0.4"
                />
              ))}

              {links.map((link) => {
                const isActiveEdge = link.from === safeIndex || link.to === safeIndex
                const hasReverse = linkSet.has(`${link.to}->${link.from}`)
                const d = buildArrowPath(spots[link.from], spots[link.to], hasReverse)
                if (!d) return null
                return (
                  <path
                    key={`link-${link.from}-${link.to}`}
                    d={d}
                    fill="none"
                    stroke={isActiveEdge ? "var(--primary)" : "var(--muted-foreground)"}
                    strokeOpacity={isActiveEdge ? 0.95 : 0.35}
                    strokeWidth={isActiveEdge ? 2 : 1.25}
                    markerEnd={`url(#${isActiveEdge ? activeMarkerId : idleMarkerId})`}
                  />
                )
              })}
            </svg>

            <div className="pointer-events-none absolute top-1/2 left-1/2 max-w-[128px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-muted/95 px-3 py-1.5 text-center text-xs font-semibold leading-tight text-foreground shadow-xs">
              {renderInlineMath(title)}
            </div>

            {parts.map((part, i) => {
              const spot = spots[i]
              const isActive = i === safeIndex
              const isLinked = connected.has(i)
              const buttonTone = isActive
                ? "border-primary bg-primary text-primary-foreground shadow-sm ring-2 ring-ring/30"
                : isLinked
                  ? "border-primary/50 bg-secondary text-secondary-foreground"
                  : "border-border bg-background/95 text-foreground hover:bg-muted"

              return (
                <button
                  key={`${part.label}-${i}`}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setActiveIndex(i)}
                  style={{ left: `${spot.xPct}%`, top: `${spot.yPct}%` }}
                  className={`absolute max-w-[118px] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-lg border px-2.5 py-1.5 text-center text-xs font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${buttonTone}`}
                >
                  {renderInlineMath(part.label)}
                </button>
              )
            })}
          </div>

          {activePart && (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="flex flex-col gap-1">
                <h4 className="text-sm font-semibold text-foreground">{renderInlineMath(activePart.label)}</h4>
                <p className="text-xs font-medium text-muted-foreground">{renderInlineMath(activePart.summary)}</p>
              </div>
              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">{renderInlineMath(activePart.details)}</p>

              {(outgoing.length > 0 || incoming.length > 0) && (
                <div className="flex flex-col gap-2 pt-1">
                  {outgoing.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Leads to:</span>
                      {outgoing.map((toIdx) => (
                        <Button
                          key={`out-${toIdx}`}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setActiveIndex(toIdx)}
                        >
                          → {renderInlineMath(parts[toIdx].label)}
                        </Button>
                      ))}
                    </div>
                  )}
                  {incoming.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Driven by:</span>
                      {incoming.map((fromIdx) => (
                        <Button
                          key={`in-${fromIdx}`}
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setActiveIndex(fromIdx)}
                        >
                          ← {renderInlineMath(parts[fromIdx].label)}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </figure>
  )
}

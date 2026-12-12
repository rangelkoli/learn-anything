import { useMemo } from 'react'
import { cn } from 'cn'
import { layoutDrawing } from '@/lib/drawing'
import { sketchArrowhead, sketchBox, sketchDot, sketchLine } from '@/lib/sketch'

const colorOf = (color) => `var(--marker-${color ?? 'ink'})`

function Stroke({ d, color, fill, style }) {
  return (
    <path
      d={d}
      pathLength={1}
      className="board-stroke"
      fill={fill ? colorOf(color) : 'none'}
      stroke={colorOf(color)}
      style={style}
    />
  )
}

function Shape({ shape, style }) {
  const { type, key, color } = shape
  if (type === 'text') {
    const { x, y, lines, anchor, size, bold, halo } = shape
    const leading = size * 1.25
    const top = y - ((lines.length - 1) * leading) / 2
    return (
      <text
        textAnchor={anchor}
        dominantBaseline="central"
        fontSize={size}
        fontWeight={bold ? 650 : 480}
        fill={colorOf(color)}
        className={cn('board-label', halo && 'board-halo')}
        style={style}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={x} y={top + index * leading}>
            {line}
          </tspan>
        ))}
      </text>
    )
  }
  if (type === 'box') return <Stroke d={sketchBox(key, shape)} color={color} style={style} />
  if (type === 'dot') return <Stroke d={sketchDot(key, shape)} color={color} fill style={style} />
  return (
    <>
      <Stroke d={sketchLine(key, shape.points, shape)} color={color} style={style} />
      {shape.arrow && <Stroke d={sketchArrowhead(key, shape.points)} color={color} style={style} />}
    </>
  )
}

const describe = (kind, shapes) =>
  `${kind} drawing: ${shapes.filter(({ type }) => type === 'text').map(({ lines }) => lines.join(' ')).join(', ')}`

/**
 * One drawing. It is laid out with everything it will hold, so pieces added by later parts land in
 * space left for them, and shows what the first `shown` parts drew.
 */
export function Drawing({ kind, lines, shown, isCurrent, freshStep }) {
  const source = JSON.stringify(lines)
  const drawing = useMemo(() => layoutDrawing(kind, JSON.parse(source)), [kind, source])
  if (!drawing) return null
  const visible = drawing.shapes.filter(({ at }) => at <= shown)
  const writing = visible.filter(({ at }) => at === freshStep)
  return (
    <svg
      role="img"
      aria-label={describe(kind, visible)}
      viewBox={`0 0 ${drawing.width} ${drawing.height}`}
      width={drawing.width}
      className="h-auto max-w-full overflow-visible"
    >
      {visible.map((shape) => {
        const turn = writing.indexOf(shape)
        // Strokes start once the words are written, one after another.
        const style = turn === -1 ? undefined : { animationDelay: `${400 + (turn / writing.length) * 400}ms` }
        const { key, cover, x, y } = shape
        return (
          <g key={key}>
            {/* Outside the ink, so it still hides the line when the label is faded. */}
            {cover && <rect x={x - cover.width / 2} y={y - cover.height / 2} {...cover} fill="var(--background)" />}
            <g className={cn('board-ink', turn !== -1 && 'is-fresh', !isCurrent(shape.at) && 'is-faded')}>
              <Shape shape={shape} style={style} />
            </g>
          </g>
        )
      })}
    </svg>
  )
}

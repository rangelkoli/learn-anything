// This function is also embedded in the offline player. Keep it self-contained.
export function draw(c, s, frame, Path = Path2D) {
  const { kind, labels, values, focus } = s,
    n = labels.length
  const beat = Number(frame >= s.cut),
    age = frame - beat * s.cut
  const ease = (x) => 1 - (1 - Math.max(0, Math.min(1, x))) ** 3
  const p = ease(age / 18),
    inView = (j) => (beat ? 1 : ease((age - (j * 6) / n) / 12))
  const active = (j) => focus[beat] === j
  const ink = '#193247',
    blue = '#2057b8',
    green = '#08705e',
    light = '#d3dedc',
    paper = '#fcfaf3',
    accent = beat ? green : blue
  function box(x, y, w, h, r, fill, stroke) {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fillStyle = fill
    c.fill()
    if (stroke) {
      c.lineWidth = 3
      c.strokeStyle = stroke
      c.stroke()
    }
  }
  function line(x, y, X, Y, color = light, w = 4, arrow = false) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(X, Y)
    if (arrow) {
      const a = Math.atan2(Y - y, X - x)
      for (const d of [-0.54, 0.54]) {
        c.moveTo(X, Y)
        c.lineTo(X - 13 * Math.cos(a + d), Y - 13 * Math.sin(a + d))
      }
    }
    c.lineWidth = w
    c.strokeStyle = color
    c.stroke()
  }
  function text(str, x, y, size, width, color = ink, wrap = false) {
    c.fillStyle = color
    c.font = '600 ' + size + 'px "Shantell Sans Variable"'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    let lines = [String(str)]
    if (wrap && c.measureText(lines[0]).width > width) {
      const words = lines[0].split(' ')
      let best = Infinity
      for (let i = 1; i < words.length; i++) {
        const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
        const longest = Math.max(...pair.map((t) => c.measureText(t).width))
        if (longest < best) {
          lines = pair
          best = longest
        }
      }
    }
    lines.forEach((t, i) =>
      c.fillText(t, x, y + (i - (lines.length - 1) / 2) * size * 1.13, width),
    )
  }
  function icon(j, x, y, size, color) {
    const shapes = s.shapes?.[j]
    if (!shapes) {
      text(j + 1, x, y, size * 0.7, size, color)
      return
    }
    c.save()
    c.translate(x - size / 2, y - size / 2)
    c.scale(size / 24, size / 24)
    c.lineWidth = 1.7
    c.strokeStyle = color
    for (const [tag, a] of shapes) {
      c.beginPath()
      if (tag === 'path') {
        c.stroke(new Path(a.d))
        continue
      }
      if (tag === 'circle') c.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2)
      if (tag === 'ellipse')
        c.ellipse(+a.cx, +a.cy, +a.rx, +a.ry, 0, 0, Math.PI * 2)
      if (tag === 'line') {
        c.moveTo(+a.x1, +a.y1)
        c.lineTo(+a.x2, +a.y2)
      }
      if (tag === 'rect')
        c.roundRect(+a.x, +a.y, +a.width, +a.height, +(a.rx || 0))
      if (tag === 'polygon' || tag === 'polyline') {
        const pts = a.points.trim().split(/[ ,]+/).map(Number)
        for (let k = 0; k < pts.length; k += 2) c.lineTo(pts[k], pts[k + 1])
        if (tag === 'polygon') c.closePath()
      }
      c.stroke()
    }
    c.restore()
  }
  function node(j, x, y, w, h) {
    c.save()
    c.globalAlpha = inView(j)
    c.translate(x, y + 15 * (1 - inView(j)))
    const a = active(j),
      color = a ? accent : ink
    if (a)
      c.scale(
        1 + 0.035 * Math.sin(p * Math.PI),
        1 + 0.035 * Math.sin(p * Math.PI),
      )
    box(-w / 2, -h / 2 + 5, w, h, 20, '#e6e8df')
    box(
      -w / 2,
      -h / 2,
      w,
      h,
      20,
      a ? (beat ? '#dcf5e8' : '#e2edff') : '#fffefa',
      a ? accent : light,
    )
    if (h < 145) {
      icon(j, -w / 2 + 34, 0, 34, color)
      text(labels[j], 23, 0, 24, w - 76, color, true)
    } else {
      icon(j, 0, -h * 0.19, Math.min(66, h * 0.31), color)
      text(labels[j], 0, h * 0.22, Math.min(34, w / 7), w - 24, color, true)
    }
    c.restore()
  }
  c.save()
  c.lineCap = 'round'
  c.lineJoin = 'round'
  box(0, 0, 1280, 720, 0, paper)
  text(s.topic, 340, 55, 23, 550, blue)
  for (let k = 0; k < s.count; k++)
    box(
      870 + (k * 340) / s.count,
      51,
      340 / s.count - 8,
      7,
      4,
      k <= s.i ? blue : light,
    )
  text(s.title, 640, 135, 49, 1150)
  const step = 1140 / n,
    center = (j) => 70 + step * (j + 0.5)
  switch (kind) {
    case 'concept':
    case 'compare':
    case 'flow': {
      const w = Math.min(520, step - 54)
      labels.forEach((_, j) => {
        if (j && kind === 'flow')
          line(
            center(j - 1) + w / 2 + 8,
            350,
            center(j) - w / 2 - 8,
            350,
            blue,
            3,
            true,
          )
        node(j, center(j), 350, w, kind === 'flow' ? 185 : 232)
      })
      if (kind === 'compare') text('vs', 640, 350, 25, 46, green)
      break
    }
    case 'cycle': {
      const pts = labels.map((_, j) => [
        640 + 410 * Math.sin((j * 2 * Math.PI) / n),
        355 - 127 * Math.cos((j * 2 * Math.PI) / n),
      ])
      pts.forEach(([x, y], j) => {
        const [X, Y] = pts[(j + 1) % n],
          dx = X - x,
          dy = Y - y
        const t = 1 / Math.max(Math.abs(dx) / 146, Math.abs(dy) / 59)
        line(
          x + dx * t,
          y + dy * t,
          X - dx * t,
          Y - dy * t,
          j === focus[beat] ? accent : ink,
          3,
          true,
        )
      })
      pts.forEach(([x, y], j) => node(j, x, y, 268, 94))
      break
    }
    case 'tree': {
      const gap = 1120 / (n - 1)
      for (let j = 1; j < n; j++) {
        const x = 80 + gap * (j - 0.5)
        line(640, 297, x, 395, active(j) ? accent : light, 4, true)
        node(j, x, 457, Math.min(370, gap - 18), 105)
      }
      node(0, 640, 244, 375, 101)
      break
    }
    case 'timeline':
      line(90, 342, 1190, 342, light, 5, true)
      labels.forEach((t, j) => {
        const x = center(j),
          d = j % 2 ? 1 : -1
        line(x, 342, x, 342 + d * 51, ink, 2)
        box(x - 11, 331, 22, 22, 11, active(j) ? accent : ink)
        c.globalAlpha = inView(j)
        text(t, x, 342 + d * 97, 28, step + 30, active(j) ? accent : ink, true)
        c.globalAlpha = 1
      })
      break
    case 'array':
      labels.forEach((t, j) => {
        const x = center(j),
          w = Math.min(180, step - 9)
        c.globalAlpha = inView(j)
        box(
          x - w / 2,
          292,
          w,
          104,
          12,
          active(j) ? accent : '#fff',
          active(j) ? accent : light,
        )
        text(t, x, 346, 34, w - 12, active(j) ? '#fff' : ink)
        c.globalAlpha = 1
      })
      text(
        '↓',
        center(focus[0]) +
          (center(focus[1]) - center(focus[0])) * (beat ? p : 0),
        248,
        56,
        70,
        accent,
      )
      break
    case 'equation':
      labels.forEach((t, j) => {
        if (j > beat) return
        c.globalAlpha = j === beat ? p : 1
        text(
          t,
          640,
          n === 1 ? 344 : 270 + j * 151,
          58,
          1070,
          active(j) ? accent : ink,
        )
        c.globalAlpha = 1
      })
      if (n === 2 && beat) text('↓', 640, 345, 34, 50, green)
      break
    case 'bars': {
      const h = 303 / n,
        max = Math.max(...values) || 1
      labels.forEach((t, j) => {
        const y = 202 + h * (j + 0.5)
        text(t, 223, y, 24, 285)
        box(390, y - 15, 640, 30, 7, '#e6eae5')
        const width = ((640 * values[j]) / max) * inView(j)
        if (width > 0)
          box(390, y - 15, width, 30, 7, active(j) ? accent : '#91adc7')
        text(values[j], 1120, y, 25, 150, active(j) ? accent : ink)
      })
      break
    }
    case 'waves': {
      const start = 345,
        width = 818
      for (let j = 0; j < 2; j++) {
        const y = 282 + 159 * j,
          color = active(j) ? accent : ink
        text(labels[j], 201, y, 29, 248, color, true)
        line(start, y, start + width, y)
        c.beginPath()
        const cycles = values[j] / Math.min(...values)
        for (let x = 0; x <= width * inView(j); x++) {
          c.lineTo(
            start + x,
            y - 56 * Math.sin((2 * Math.PI * cycles * x) / width),
          )
        }
        c.strokeStyle = color
        c.lineWidth = 5
        c.stroke()
      }
      if (beat) line(start + width * p, 206, start + width * p, 515, green, 2)
      break
    }
    case 'line': {
      const low = Math.min(...values),
        high = Math.max(...values)
      const X = (j) => 150 + (980 * j) / (n - 1),
        Y = (j) =>
          high === low ? 340 : 435 - (185 * (values[j] - low)) / (high - low)
      line(105, 465, 1175, 465)
      labels.forEach((t, j) => {
        const x = X(j),
          y = Y(j),
          q = inView(j)
        if (j)
          line(
            X(j - 1),
            Y(j - 1),
            X(j - 1) + (x - X(j - 1)) * q,
            Y(j - 1) + (y - Y(j - 1)) * q,
            blue,
            5,
          )
        c.globalAlpha = q
        box(x - 10, y - 10, 20, 20, 10, active(j) ? green : blue)
        text(values[j], x, y - 36, 27, 170, active(j) ? green : ink)
        text(t, x, 502, 22, 180, ink, true)
        c.globalAlpha = 1
      })
      break
    }
    default:
      throw Error('Unknown scene')
  }
  c.globalAlpha = p
  box(72, 554, 1136, 114, 22, '#e0f2e7')
  text(s.notes[beat], 640, 611, 32, 1070, green, true)
  c.restore()
}

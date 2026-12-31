import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { tall, wide } from '../mountains'

type Color = [number, number, number]
interface Point { x: number; y: number }
interface Corner extends Point { peak: boolean }
interface Summit extends Corner { snow: number; side: number; tilt: number }
/** Peaks above the snowline have snow. */
interface Ridge { z: number; points: Corner[]; snowline: number; summit?: Summit; foothill?: boolean }
interface Board { picture: HTMLCanvasElement; width: number; height: number; post: number; sunk: number; turn: number }

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Color
const mix = (a: Color, b: Color, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Color
const css = (color: Color) => `rgb(${color.map(Math.round).join(' ')})`
const clamp = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => t * t * (3 - 2 * t)

const sky = rgb('#ee8f6b')
const light = rgb('#ffd9b0')
const snow = rgb('#fff1dc')
const ink = '#17201b'
const apricot = '#f4b183'
// How far away a range is decides its size and color. See mountains.ts for the distances of the front page.
const FAR = 8
const shades: [number, Color][] = [[FAR, sky], [4.4, rgb('#e0665a')], [2.5, rgb('#8e3b63')], [1.3, rgb('#4a2350')], [.5, rgb('#24122e')]]
const GONE = .12
const SPEED = 1.15
// The ending, in seconds: a summit glints, the view zooms into its snow, and the snow fades to the projects.
const GLINT = .45
const ZOOM_START = .25
const ZOOM = 1.7
const FADE = .3
const CLOSEST = 25

const between = (from: number, to: number) => from + Math.random() * (to - from)

function shade(z: number): Color {
  const near = shades.findIndex(([distance]) => z >= distance)
  if (near === 0) return sky
  if (near < 0) return shades[shades.length - 1][1]
  const [[from, a], [to, b]] = [shades[near - 1], shades[near]]
  return mix(a, b, (from - z) / (from - to))
}

// Lower in the middle, so the way to the sun stays open. One unit is the size of the scene at distance 1.
// Some ranges have a summit at x that stands out. Height goes from 0, down in the valley, to 1, above the horizon. The
// highest is lower close to the middle, and on the left, so it leaves the view at the side before it reaches the heading.
// Ranges without a summit can lie lower, so together they cover the ground. Open is how much the middle lies below the sides.
function newRidge(z: number, spot?: { x: number; height: number }, lower = 0, open = .58): Ridge {
  const points: Corner[] = []
  for (let x = -5, peak = true; x < 5; x += between(.16, .36), peak = !peak) {
    const slope = Math.min(1, Math.abs(x) / 1.1)
    points.push({ x, y: lower + .62 - open * slope - (peak ? between(.1, .32) : between(-.08, 0)), peak })
  }
  const snowline = lower + (open ? .02 : .42) // On flat ground, about half of the peaks.
  if (!spot) return { z, points, snowline }
  const { x } = spot
  const highest = (x > 0 ? -.42 : -.16) * Math.abs(x)
  const lowest = .36 - .53 * Math.abs(x)
  const y = lowest + (highest - lowest) * spot.height
  const summit = { x, y, peak: true, snow: between(2.8, 3.8), side: Math.random() < .5 ? -1 : 1, tilt: between(-.09, .09) }
  const left = { x: x - between(.2, .34), y: y + between(.24, .38), peak: false }
  const right = { x: x + between(.2, .34), y: y + between(.24, .38), peak: false }
  return { z, summit, snowline, points: [...points.filter(p => p.x < left.x - .02), left, summit, right, ...points.filter(p => p.x > right.x + .02)] }
}

// Places summits all over the view: never in a column or at a height that was just used, nor three in a row on one side,
// and never right in the middle.
function placeSummits() {
  const columns = [-.44, -.3, -.17, .17, .3, .44]
  const used: number[] = []
  let row = 0
  return () => {
    const [last, before] = used
    const free = columns.filter(x => !used.includes(x) && !(x * last > 0 && x * before > 0))
    const column = free[Math.floor(Math.random() * free.length)]
    used.unshift(column)
    used.length = Math.min(used.length, 3)
    row = (row + (Math.random() < .5 ? 1 : 2)) % 3
    return { x: column + between(-.05, .05), height: (row + Math.random()) / 3 }
  }
}

// Whether a nearer range stands in front of a summit, or almost.
function isHidden({ summit, z }: Ridge, ridges: Ridge[]) {
  return !!summit && ridges.some(({ z: near, points }) => {
    if (near >= z) return false
    const x = summit.x / z * near
    const next = points.findIndex(p => p.x > x)
    if (next < 1) return false
    const [a, b] = [points[next - 1], points[next]]
    return (a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x)) / near < summit.y / z + .04
  })
}

// The snow on a peak, down to the given part of its slopes. One unit is the height of the scene at distance 1.
function drawSnow(context: CanvasRenderingContext2D, top: Point, left: Point, right: Point, unit: number, edge = .34, deep = 1) {
  const down = (to: Point, t: number, drop = 0) => context.lineTo(top.x + (to.x - top.x) * t, top.y + (to.y - top.y) * t + drop * deep * unit)
  context.beginPath()
  context.moveTo(top.x, top.y)
  down(left, edge); down(left, .16, .012); down(left, .06, .06); down(right, .1, .02); down(right, .2, .045); down(right, edge)
  context.fill()
}

// A small copy of the signs on the front page. One unit is the height of the scene at distance 1.
function drawSign(context: CanvasRenderingContext2D, { x, y }: Point, unit: number, side: number, tilt: number) {
  context.save()
  context.translate(x, y)
  context.fillStyle = ink
  context.fillRect(-.004 * unit, -.06 * unit, .008 * unit, .066 * unit)
  context.translate(0, -.062 * unit)
  context.rotate(tilt)
  context.scale(side * unit, unit)
  context.beginPath()
  for (const [px, py] of [[-.07, -.024], [.05, -.024], [.078, 0], [.05, .024], [-.07, .024]]) context.lineTo(px, py)
  context.closePath()
  context.fillStyle = apricot
  context.fill()
  context.strokeStyle = ink
  context.lineWidth = .007
  context.setLineDash([])
  context.stroke()
  context.restore()
}

// Copies a sign of the front page. The board becomes a picture, because drawing text at a new size in every frame is slow.
function copySign(sign: HTMLElement, i: number): Board {
  const button = sign.querySelector('button')!
  const face = sign.querySelector<HTMLElement>('.face')!
  const style = getComputedStyle(face)
  const [width, height] = [button.offsetWidth, button.offsetHeight]
  const point = 1.5 * parseFloat(getComputedStyle(document.documentElement).fontSize) // As in index.css.
  const picture = document.createElement('canvas')
  const sharpness = 3 // It grows as it comes closer.
  picture.width = width * sharpness
  picture.height = height * sharpness
  const context = picture.getContext('2d')
  if (context) {
    const arrow = (left: number, top: number, w: number, h: number) => {
      context.beginPath()
      for (const [x, y] of [[0, 0], [w - point, 0], [w, h / 2], [w - point, h], [0, h]]) context.lineTo(left + (i === 0 ? w - x : x), top + y)
      context.fill()
    }
    context.scale(sharpness, sharpness)
    context.fillStyle = ink
    arrow(0, 0, width, height)
    context.fillStyle = apricot
    arrow(face.offsetLeft, face.offsetTop, face.offsetWidth, face.offsetHeight)
    context.fillStyle = ink
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    context.letterSpacing = style.letterSpacing
    const text = face.textContent ?? ''
    const { fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = context.measureText(text)
    const middle = face.offsetTop + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2
    context.fillText(text, face.offsetLeft + parseFloat(style.paddingLeft), middle + (above - below) / 2)
  }
  return {
    picture, width, height, post: sign.offsetHeight - height, sunk: sign.offsetHeight + new DOMMatrix(getComputedStyle(sign).transform).m42,
    turn: parseFloat(getComputedStyle(button).rotate) * Math.PI / 180 || 0,
  }
}

function drawFrontSign(context: CanvasRenderingContext2D, { x, y }: Point, zoom: number, { picture, width, height, post, sunk, turn }: Board) {
  context.save()
  context.translate(x, y)
  context.scale(zoom, zoom)
  context.translate(0, sunk - post)
  context.fillStyle = ink
  context.fillRect(-5.5, 0, 11, post)
  context.translate(0, -height / 2)
  context.rotate(turn)
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, -width / 2, -height / 2, width, height)
  context.restore()
}

// The dotted path of the front page, from below the snow down.
function drawTrail(context: CanvasRenderingContext2D, { x, y }: Point, unit: number, side: number, color: Color) {
  const at = (px: number, py: number) => [x + side * px * unit, y + py * unit] as const
  context.beginPath()
  context.moveTo(...at(.005, .19))
  context.bezierCurveTo(...at(.02, .25), ...at(-.05, .27), ...at(-.03, .32))
  context.bezierCurveTo(...at(-.01, .37), ...at(.09, .38), ...at(.06, .45))
  context.bezierCurveTo(...at(.03, .52), ...at(-.08, .52), ...at(-.05, .62))
  context.strokeStyle = css(mix(color, snow, .6))
  context.lineWidth = .013 * unit
  context.lineCap = 'round'
  context.setLineDash([.001 * unit, .036 * unit])
  context.stroke()
}

interface Props { loading: boolean; arrived: boolean }

/** Flies over endless mountains while a search runs. Once projects arrive, it zooms into the snow of a summit, which fades to show them. */
export default function Flight({ loading, arrived }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const landing = useRef(false)
  const [done, setDone] = useState(!loading)
  const visible = !done && (loading || arrived)

  // Before the browser reports that the results changed the page's size.
  useLayoutEffect(() => { landing.current = !loading }, [loading])
  // Ended without projects, or motion was turned off: nothing may play later.
  useEffect(() => { if (!loading && !arrived) setDone(true) }, [loading, arrived])
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    const main = canvas?.closest('main')
    const page = main?.parentElement
    if (!visible || !canvas || !context || !main || !page) return

    let width = 0, height = 0, sceneHeight = 0
    let signs: Board[] = []
    const measure = () => {
      width = page.clientWidth
      const [whole, scene] = [page.getBoundingClientRect(), main.getBoundingClientRect()] // Not whole pixels, so no seam shows.
      const top = scene.top - whole.top
      height = whole.height - top
      sceneHeight = scene.height
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      canvas.style.top = `${top}px`
      canvas.style.height = `${height}px`
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      signs = Array.from(main.querySelectorAll<HTMLElement>('.summits li'), copySign)
    }
    // Resizing clears the canvas, so it waits for the next frame, which paints it again.
    measure()
    let resized = false
    const observer = new ResizeObserver(() => { resized = true })
    observer.observe(page)
    observer.observe(main)

    // Start from the picture on the front page.
    const small = window.matchMedia('(max-width: 46rem)').matches
    const scene = small ? tall : wide
    const sunStart = small ? { x: .8, y: .21, size: 52 } : { x: .756, y: .247, size: 92 }
    const home = scene.ranges.map(range => ({
      start: range.distance,
      fill: rgb(range.fill),
      path: new Path2D(range.d),
      snow: (range.snow ?? []).map(d => new Path2D(d)),
      lateSnow: range.lateSnow && new Path2D(range.lateSnow),
      trails: (range.trails ?? []).map(trail => new Path2D(trail.d)),
    }))
    const ridges: Ridge[] = []
    const nextSpot = placeSummits()
    // Low hills in the valley behind the mountains with signs. Without them the ground is bare once those have passed.
    // They stay below the peaks of the farthest range of the front page, which would seem to vanish behind them.
    for (let z = 3.15; z < scene.ranges[0].distance - .3; z += between(.35, .5)) {
      ridges.unshift({ ...newRidge(z, undefined, .45, 0), foothill: true })
    }
    // The first ranges behind that one lie low as well, so its peaks keep standing out.
    const back = scene.ranges[0].distance
    ;[.45, .3, .15].forEach((lower, i) => ridges.unshift(newRidge(back + .4 + i * .45, undefined, lower)))
    let farthest = back + 1.3
    let untilSummit = 0
    const ahead = between(.42, .58) // Where the sun ends up, across the view.
    let target: Ridge | 'front page' | null = null
    let center = { x: 0, y: 0 }

    let frame = 0, last = 0, time = 0, travelled = 0, landed = 0
    const draw = (now: number) => {
      // Once projects arrive, the results behind it have changed the page.
      if (resized && !landing.current) measure()
      resized = false
      if (landing.current) canvas.style.pointerEvents = 'auto' // Nobody should press a project they cannot see yet.
      const step = last ? Math.min(.05, (now - last) / 1000) : 0
      last = now
      time += step
      if (landing.current) landed += step
      // Faster over the ground behind the front page, until the first new range is near.
      const hurry = 1 + .7 * ease(clamp((time - .7) / .5)) * (1 - ease(clamp(travelled - 2.7)))
      const moved = step * SPEED * hurry * ease(clamp(time / .9)) * (1 - .85 * ease(clamp(landed / GLINT)))
      travelled += moved
      farthest -= moved
      while (farthest < FAR - 1) {
        farthest += between(.42, .62) // Close together, so the ground below a range is never empty for long.
        ridges.unshift(untilSummit ? newRidge(farthest, undefined, between(0, .3)) : newRidge(farthest, nextSpot()))
        // Two ranges apart, sometimes three or one.
        untilSummit = untilSummit ? untilSummit - 1 : Math.floor(between(.7, 2.3))
      }
      ridges.forEach(ridge => { ridge.z -= moved })
      while (ridges.length && ridges[ridges.length - 1].z < GONE) ridges.pop()

      // Turn towards the sun, then keep it ahead.
      const turn = ease(clamp(time / 1.8))
      const from = { x: sunStart.x * width, y: sunStart.y * sceneHeight }
      const sun = { x: from.x + (ahead * width - from.x) * turn, y: from.y + (sceneHeight * .36 - from.y) * turn }
      // The mountains with signs pass a little below and to the side, so no sign ends up in front of the sun or the text.
      // The ones behind them stay where they are and cover the ground.
      const past = (distance: number) => {
        const aside = distance > 3 ? { x: 0, y: 0 } : { x: width * .2, y: sceneHeight * .12 }
        return { eye: { x: sun.x - aside.x, y: sun.y - aside.y }, origin: { x: from.x - aside.x, y: from.y - aside.y } }
      }
      const unitX = Math.max(width, sceneHeight) * .75
      context.fillStyle = css(sky)
      context.fillRect(0, 0, width, height)

      if (landing.current && !target) {
        // The front page's summit soon drifts off to the side; by then the first new one is in view.
        const inView = ridges.filter(({ summit, z }) => summit && z > 1.3 && Math.abs(sun.x + summit.x * unitX / z - width / 2) < width * .38)
        const nearest = inView.filter(ridge => !isHidden(ridge, ridges)).pop() ?? inView.pop()
        target = travelled < .4 || !nearest ? 'front page' : nearest
        const { top, bottom } = canvas.getBoundingClientRect() // Aim at the part that is on screen.
        center = { x: width / 2, y: (Math.max(0, top) + Math.min(window.innerHeight, bottom)) / 2 - top }
      }
      const zoomed = ease(clamp((landed - ZOOM_START) / ZOOM))
      let glint: Point | null = null
      context.save()
      if (target) {
        const aim = { x: 0, y: 0 }
        let snowDepth
        if (target === 'front page') {
          const { x, y, distance } = scene.summits[1]
          const { eye, origin } = past(distance)
          const size = distance / Math.max(GONE, distance - travelled)
          Object.assign(aim, { x: eye.x + (x / scene.width * width - origin.x) * size, y: eye.y + (y / scene.height * sceneHeight - origin.y) * size })
          snowDepth = .02 * sceneHeight * size
        } else {
          const { x, y } = target.summit!
          Object.assign(aim, { x: sun.x + x * unitX / target.z, y: sun.y + y * sceneHeight / target.z })
          snowDepth = .07 * sceneHeight / target.z
        }
        const scale = CLOSEST ** zoomed
        const into = { x: aim.x, y: aim.y + snowDepth }
        const pan = 1 - 1 / scale
        const place = { x: into.x + (center.x - into.x) * pan, y: into.y + (center.y - into.y) * pan }
        glint = { x: place.x, y: place.y - snowDepth * scale }
        context.translate(place.x, place.y)
        context.scale(scale, scale)
        context.translate(-into.x, -into.y)
      }
      context.fillStyle = css(light)
      context.beginPath()
      context.arc(sun.x, sun.y, sunStart.size, 0, 2 * Math.PI)
      context.fill()

      const drawRidge = (ridge: Ridge) => {
        const { z } = ridge
        const color = shade(ridge.foothill ? z - .9 : z)
        // Only what can be seen, with room for the view to move while it zooms.
        const beyond = (edge: number) => ridge.points.findIndex(p => sun.x + p.x * unitX / z > edge * width)
        const end = beyond(1.3)
        const points = ridge.points.slice(Math.max(0, beyond(-.3) - 2), end < 0 ? undefined : end + 2)
        const leaving = clamp((z - GONE) / .12)
        const at = (p: Point) => ({ x: sun.x + p.x * unitX / z, y: sun.y + p.y * sceneHeight / z })
        const line = points.map(at)
        context.globalAlpha = leaving * clamp((FAR - z) / 2.4) * ease(clamp(ridge.foothill ? travelled / .9 : time))
        context.fillStyle = css(color)
        context.beginPath()
        context.moveTo(line[0].x, height)
        line.forEach(p => context.lineTo(p.x, p.y))
        context.lineTo(line[line.length - 1].x, height)
        context.fill()
        // Snow on the high peaks, clearer as they come closer.
        const whiteness = clamp((ridge.summit ? 6.8 - z : 5.4 - z) / 2.6 + (ridge === target ? landed / ZOOM_START : 0))
        context.fillStyle = css(mix(color, snow, whiteness))
        points.forEach((p, i) => {
          if (!p.peak || !points[i - 1] || !points[i + 1] || (p.y > ridge.snowline && p !== ridge.summit)) return
          if (p === ridge.summit) drawSnow(context, line[i], line[i - 1], line[i + 1], sceneHeight / z, .55, ridge.summit.snow)
          else drawSnow(context, line[i], line[i - 1], line[i + 1], sceneHeight / z)
        })
        if (ridge.summit) {
          const unit = sceneHeight / z
          context.globalAlpha = leaving * clamp((6.8 - z) / 2.6) * ease(clamp(time))
          drawTrail(context, at(ridge.summit), unit, ridge.summit.side, color)
          drawSign(context, at(ridge.summit), Math.min(unit, .9 * sceneHeight), ridge.summit.side, ridge.summit.tilt)
        }
        context.globalAlpha = 1
      }

      const drawHome = (range: typeof home[number]) => {
        const z = range.start - travelled
        if (z < GONE) return
        const zoom = range.start / z
        const { eye, origin } = past(range.start)
        const left = eye.x - origin.x * zoom
        const put = (path: Path2D) => {
          const placed = new Path2D()
          // A mirrored copy on each side, because the picture ends where the front page does.
          for (const [x, direction] of [[left, 1], [left, -1], [left + 2 * width * zoom, -1]]) {
            placed.addPath(path, new DOMMatrix([direction * width / scene.width * zoom, 0, 0, sceneHeight / scene.height * zoom, x, eye.y - origin.y * zoom]))
          }
          return placed
        }
        const color = mix(range.fill, shade(z - .9), clamp(travelled * 1.6)) // Darker than the new ranges behind it.
        context.fillStyle = css(color)
        context.fill(put(range.path))
        context.strokeStyle = css(mix(color, snow, .6))
        context.lineWidth = 4 * zoom
        context.lineCap = 'round'
        context.setLineDash([zoom, 13 * zoom])
        range.trails.forEach(trail => context.stroke(put(trail)))
        if (range.lateSnow) {
          context.fillStyle = css(mix(color, snow, clamp(travelled / 1.2)))
          context.fill(put(range.lateSnow))
        }
        context.fillStyle = css(snow)
        range.snow.forEach(cap => context.fill(put(cap)))
        scene.summits.forEach(({ x, y, distance }, i) => {
          if (distance !== range.start || !range.snow.length) return
          const top = { x: left + x / scene.width * width * zoom, y: eye.y + (y / scene.height * sceneHeight - origin.y) * zoom }
          context.globalAlpha = 1 - clamp((zoomed - .2) / .2) // Its post would block the view of the snow.
          if (signs[i]) drawFrontSign(context, top, zoom, signs[i])
          context.globalAlpha = 1
        })
      }
      const layers = [
        ...ridges.map(ridge => ({ z: ridge.z, draw: () => drawRidge(ridge) })),
        ...home.map(range => ({ z: range.start - travelled, draw: () => drawHome(range) })),
      ]
      layers.sort((a, b) => b.z - a.z).forEach(layer => layer.draw())
      // The footer sits on the ground of the front page.
      if (travelled < .4) {
        context.fillStyle = css(shades[4][1])
        context.fillRect(0, sceneHeight, width, height - sceneHeight)
      }
      context.restore()

      if (glint && landed < GLINT) {
        const size = 46 * Math.sin(Math.PI * landed / GLINT)
        context.fillStyle = '#fffaf0'
        context.beginPath()
        for (let i = 0; i < 8; i += 1) {
          const angle = i * Math.PI / 4 + landed
          const reach = i % 2 ? size * .14 : size
          context.lineTo(glint.x + Math.cos(angle) * reach, glint.y + Math.sin(angle) * reach)
        }
        context.fill()
      }
      // However far away the summit was, end on nothing but snow.
      context.globalAlpha = clamp((zoomed - .7) / .3)
      context.fillStyle = css(snow)
      context.fillRect(0, 0, width, height)
      context.globalAlpha = 1

      canvas.style.opacity = String(1 - clamp((landed - ZOOM_START - ZOOM) / FADE))
      if (landed >= ZOOM_START + ZOOM + FADE) setDone(true)
      else frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(frame); observer.disconnect() }
  }, [visible])

  return visible ? <canvas ref={canvasRef} className="flight" aria-hidden="true" /> : null
}

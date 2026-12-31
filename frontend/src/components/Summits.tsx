import { Fragment } from 'react'
import { tall, wide, type Scene } from '../mountains'

interface Props { examples: string[]; onPick: (example: string) => void }

/** Also laid out, but hidden, during a search: the flight measures the signs so it can draw them passing by. */
export const Signs = ({ examples, onPick, hidden }: { examples: string[]; onPick?: (example: string) => void; hidden?: boolean }) => <ul style={hidden ? { visibility: 'hidden' } : undefined}>
  {examples.map(example => <li key={example}>
    <button onClick={() => onPick?.(example)}><span className="edge"><span className="face">{example}</span></span></button>
  </li>)}
</ul>

// Both drawings stretch to fill the scene, so the signs can sit on the peaks by percentage (see .summits li in index.css).
// Each trail is drawn right after its mountain, so the mountains in front hide its lower part.
const Drawing = ({ scene, className }: { scene: Scene; className: string }) => <svg className={`scene ${className}`} viewBox={`0 0 ${scene.width} ${scene.height}`} preserveAspectRatio="none" aria-hidden="true">
  {scene.ranges.map(({ fill, d, trails = [], snow = [] }) => <Fragment key={d}>
    <path fill={fill} d={d} />
    {trails.map(trail => <path key={trail.d} className={`trail trail-${trail.sign}`} d={trail.d} />)}
    {snow.map(cap => <path key={cap} className="snow" d={cap} />)}
  </Fragment>)}
</svg>

export default function Summits({ examples, onPick }: Props) {
  return (
    <section className="summits" aria-labelledby="examples">
      <span className="sun" aria-hidden="true" />
      <h2 id="examples">Not sure yet? Pick a summit.</h2>
      <Signs examples={examples} onPick={onPick} />
      <Drawing scene={wide} className="scene-wide" />
      <Drawing scene={tall} className="scene-tall" />
    </section>
  )
}

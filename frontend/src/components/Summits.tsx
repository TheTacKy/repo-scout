interface Props { examples: string[]; onPick: (example: string) => void }

// Both drawings stretch to fill the scene, so the signs can sit on the peaks by percentage (see .summits li in index.css).
// Each trail is drawn right after its mountain, so the mountains in front hide its lower part.
const Wide = () => <svg className="scene scene-wide" viewBox="0 0 1280 606" preserveAspectRatio="none" aria-hidden="true">
  <path fill="#e0665a" d="M0 330 120 240 210 300 330 190 460 320 590 235 720 330 860 250 1000 330 1130 215 1280 310V606H0z" />
  <path fill="#8e3b63" d="M0 420 90 380 262 232 392 372 480 330 650 460 760 390 880 300 1015 210 1150 345 1280 290V606H0z" />
  <path fill="#fff1dc" d="m262 232-50 43 24-5 18 22 20-24 22 15 22 9zM1015 210l-67 45 30-5 18 26 24-24 24 20 30-3z" />
  <path className="trail trail-1" d="M210 520c60-40-30-60 30-105s70-50 28-90 12-55-6-88" />
  <path className="trail trail-3" d="M1090 480c-60-40 30-60-40-105s-60-45-20-85-10-40-15-75" />
  <path fill="#4a2350" d="M0 520 170 470 340 510 470 440 632 318 790 452 930 500 1100 440 1280 510V606H0z" />
  <path fill="#fff1dc" d="m632 318-58 44 28-4 18 26 20-26 24 18 20-14z" />
  <path className="trail trail-2" d="M640 606c-40-36 60-66 10-101s-90-35-40-75 40-40 22-107" />
  <path fill="#24122e" d="M0 575C240 530 420 560 640 548s410-28 640 18v40H0z" />
  <path fill="#24122e" d="m60 500 24 62H36zM104 520l19 44H85zM150 488l26 70h-52zM1108 486l25 62h-50zM1158 508l18 44h-36zM1206 480l28 74h-56z" />
</svg>

const Tall = () => <svg className="scene scene-tall" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  <path fill="#e0665a" d="M0 36 14 27 26 34 60 24 78 35 90 28 100 34V100H0z" />
  <path fill="#8e3b63" d="M0 47 36 31 58 46 74 41 100 52V100H0z" />
  <path fill="#fff1dc" d="m36 31-9 4 4-.4 4 2.4 4-2.2 6 2.4z" />
  <path className="trail trail-1" d="M30 64c12-5-6-9 4-15s6-10 2-17" />
  <path fill="#6a2d5b" d="M0 68 22 62 56 53 80 65 100 60V100H0z" />
  <path fill="#fff1dc" d="m56 53-13 3.4 5-.3 5 2.3 5-2.1 7 2z" />
  <path className="trail trail-2" d="M66 88c-14-5 8-9-4-15s-10-9-6-19" />
  <path fill="#4a2350" d="M0 86 20 82 47 75 74 86 100 80V100H0z" />
  <path fill="#fff1dc" d="m47 75-12 3.1 5-.2 5 2.2 5-2 6 1.8z" />
  <path className="trail trail-3" d="M54 100c-14-4 6-8-4-13s-6-5-3-11" />
  <path fill="#24122e" d="M0 95c30-5 60 1 100-3v8H0z" />
</svg>

export default function Summits({ examples, onPick }: Props) {
  return (
    <section className="summits" aria-labelledby="examples">
      <span className="sun" aria-hidden="true" />
      <h2 id="examples">Not sure yet? Pick a summit.</h2>
      <ul>
        {examples.map(example => <li key={example}>
          <button onClick={() => onPick(example)}><span className="edge"><span className="face">{example}</span></span></button>
        </li>)}
      </ul>
      <Wide />
      <Tall />
    </section>
  )
}

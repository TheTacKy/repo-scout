/** Late snow is not on the front page. It appears when a search flies closer. */
export interface Range { distance: number; fill: string; d: string; trails?: { sign: number; d: string }[]; snow?: string[]; lateSnow?: string }
/** The summits are the tops of the snowy peaks, in the order of the signs that stand on them. */
export interface Scene { width: number; height: number; summits: { x: number; y: number; distance: number }[]; ranges: Range[] }

// The front page shows these, and a search flies off from them. Farthest range first; distance 1 is right in front.
// The snow ends on corners of its mountain, and the mountain top dips under it, so no edge shows through.
export const wide: Scene = {
  width: 1280, height: 606, summits: [{ x: 262, y: 232, distance: 3 }, { x: 632, y: 318, distance: 1.8 }, { x: 1015, y: 210, distance: 3 }],
  ranges: [
    { distance: 4.6, fill: '#e0665a', d: 'M0 330 120 240 210 300 330 190 460 320 590 235 720 330 860 250 1000 330 1130 215 1280 310V606H0z',
      lateSnow: 'M120 240 79 271 101 256 113 253 129 249 138 258 151 260zM330 190 289 227 311 209 323 205 343 206 356 222 374 234zM590 235 546 264 569 250 582 248 603 247 616 260 634 267zM860 250 812 277 838 264 852 263 874 261 888 272 908 277zM1130 215 1086 254 1109 235 1122 230 1145 227 1160 240 1181 247z' },
    { distance: 3, fill: '#8e3b63', d: 'M0 420 90 380 212 275.02 262 254 318 292.31 392 372 480 330 650 460 760 390 880 300 948 254.67 1015 230 1074 269 1150 345 1280 290V606H0z',
      trails: [{ sign: 1, d: 'M210 520c60-40-30-60 30-105s70-50 28-90 12-55-6-88' }, { sign: 3, d: 'M1090 480c-60-40 30-60-40-105s-60-45-20-85-10-40-15-75' }],
      snow: ['M262 232 212 275.02 236 270 254 292 274 268 296 283 318 292.31z', 'M1015 210 948 254.67 978 250 996 276 1020 252 1044 272 1074 269z'] },
    { distance: 1.8, fill: '#4a2350', d: 'M0 520 170 470 340 510 470 440 574 361.68 632 338 684 362.1 790 452 930 500 1100 440 1280 510V606H0z',
      trails: [{ sign: 2, d: 'M640 606c-40-36 60-66 10-101s-90-35-40-75 40-40 22-107' }],
      snow: ['M632 318 574 361.68 602 358 620 384 640 358 664 376 684 362.1z'] },
    { distance: 1, fill: '#24122e', d: 'M0 575C240 530 420 560 640 548s410-28 640 18v40H0z' },
    { distance: 1, fill: '#24122e', d: 'm60 500 24 62H36zM104 520l19 44H85zM150 488l26 70h-52zM1108 486l25 62h-50zM1158 508l18 44h-36zM1206 480l28 74h-56z' },
  ],
}

export const tall: Scene = {
  width: 100, height: 100, summits: [{ x: 36, y: 31, distance: 3 }, { x: 56, y: 53, distance: 2.4 }, { x: 47, y: 75, distance: 1.8 }],
  ranges: [
    { distance: 4.6, fill: '#e0665a', d: 'M0 36 14 27 26 34 60 24 78 35 90 28 100 34V100H0z',
      lateSnow: 'M14 27 9.2 30.1 11.8 28.7 13.2 28.8 15.2 28.1 16.4 29.4 18.1 29.4zM60 24 48.4 27.4 54.6 25.9 58 25.9 61.8 25.5 63.6 27.2 66.1 27.7zM90 28 85.9 30.4 88.1 29.4 89.3 29.7 91 29 92 30.2 93.4 30z' },
    { distance: 3, fill: '#8e3b63', d: 'M0 47 27 35 36 32.8 45 37.14 58 46 74 41 100 52V100H0z',
      trails: [{ sign: 1, d: 'M30 64c12-5-6-9 4-15s6-10 2-17' }],
      snow: ['M36 31 27 35 31 34.6 35 37 39 34.8 45 37.14z'] },
    { distance: 2.4, fill: '#6a2d5b', d: 'M0 68 22 62 43 56.44 56 54.6 65 57.5 80 65 100 60V100H0z',
      trails: [{ sign: 2, d: 'M66 88c-14-5 8-9-4-15s-10-9-6-19' }],
      snow: ['M56 53 43 56.44 48 56.1 53 58.4 58 56.3 65 57.5z'] },
    { distance: 1.8, fill: '#4a2350', d: 'M0 86 20 82 35 78.11 47 76.4 56 78.67 74 86 100 80V100H0z',
      trails: [{ sign: 3, d: 'M54 100c-14-4 6-8-4-13s-6-5-3-11' }],
      snow: ['M47 75 35 78.11 40 77.9 45 80.1 50 78.1 56 78.67z'] },
    { distance: 1, fill: '#24122e', d: 'M0 95c30-5 60 1 100-3v8H0z' },
  ],
}

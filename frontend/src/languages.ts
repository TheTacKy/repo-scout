import data from './language-data'

export interface Match { name: string; via?: string }

// Shown before anything is typed, and first among equal matches.
const popular = ['Python', 'JavaScript', 'TypeScript', 'Java', 'C#', 'C++', 'C', 'Go', 'Rust', 'PHP', 'Ruby', 'Swift', 'Kotlin', 'Dart', 'Shell', 'HTML', 'CSS', 'Lua', 'R', 'Scala']

// People also name the tool they know. These are not languages, so they only suggest, best guess first.
const tools: Record<string, string[]> = {
  '.NET': ['C#', 'F#', 'Visual Basic .NET'], dotnet: ['C#', 'F#', 'Visual Basic .NET'], Android: ['Kotlin', 'Java'], Angular: ['TypeScript'], Arduino: ['C++', 'C'], Deno: ['TypeScript'],
  Django: ['Python'], Express: ['JavaScript', 'TypeScript'], FastAPI: ['Python'], Flask: ['Python'], Flutter: ['Dart'], Godot: ['GDScript', 'C#'],
  iOS: ['Swift', 'Objective-C'], jQuery: ['JavaScript'], Laravel: ['PHP'], MySQL: ['TSQL', 'PLpgSQL'], 'Next.js': ['TypeScript', 'JavaScript'],
  'Node.js': ['JavaScript', 'TypeScript'], OpenGL: ['GLSL', 'C++'], Phoenix: ['Elixir'], Postgres: ['PLpgSQL'], PyTorch: ['Python', 'Jupyter Notebook'], Rails: ['Ruby'], React: ['TypeScript', 'JavaScript'],
  'React Native': ['TypeScript', 'JavaScript'], Roblox: ['Luau', 'Lua'], 'Ruby on Rails': ['Ruby'], 'Spring Boot': ['Java', 'Kotlin'], Spring: ['Java', 'Kotlin'], SQL: ['PLpgSQL', 'TSQL', 'PLSQL'],
  SwiftUI: ['Swift'], TensorFlow: ['Python', 'Jupyter Notebook'], Unity: ['C#'], Unreal: ['C++'], 'Vue.js': ['Vue', 'TypeScript', 'JavaScript'], WordPress: ['PHP'],
}

// "C sharp", "c-sharp" and "CSharp" are the same thing to a person.
const key = (text: string) => text.toLowerCase().replace(/[\s._-]+/g, '')
// GitHub files Django templates under HTML, but someone typing Django means Python.
const toolKeys = new Set(Object.keys(tools).map(key))
// "React.js" and "React" are the same tool.
const base = (name: string) => name.replace(/js$/, '')
const letters = (name: string) => [...name].sort().join('')
const entries = data.split('\n').map(line => {
  const [name, ...aliases] = line.split('|')
  return { name, key: key(name), aliases: aliases.map(text => ({ text, key: key(text) })).filter(alias => !toolKeys.has(alias.key)) }
})
const place = (name: string) => { const i = popular.indexOf(name); return i < 0 ? popular.length : i }

export const LANGUAGE_COUNT = entries.length

/** The language with exactly this name, in GitHub's spelling. */
export function findLanguage(text: string): string | undefined {
  const typed = key(text)
  return typed ? (entries.find(entry => entry.key === typed) ?? entries.find(entry => entry.aliases.some(alias => alias.key === typed)))?.name : undefined
}

/** Languages for what has been typed so far, best match first. */
export function suggestLanguages(text: string, limit = 40): Match[] {
  if (!text.trim()) return popular.map(name => ({ name }))
  const typed = key(text)
  if (!typed) return []
  const found = new Map<string, { rank: number; via?: string }>()
  const add = (name: string, rank: number, via?: string) => { const old = found.get(name); if (!old || rank < old.rank) found.set(name, { rank, via }) }
  for (const entry of entries) {
    if (entry.key === typed) add(entry.name, 0)
    else if (entry.key.startsWith(typed)) add(entry.name, 3)
    else if (entry.key.includes(typed)) add(entry.name, 6)
    for (const alias of entry.aliases) {
      if (alias.key === typed) add(entry.name, 1, alias.text)
      else if (alias.key.startsWith(typed)) add(entry.name, 5, alias.text)
    }
  }
  for (const [tool, names] of Object.entries(tools)) {
    const exact = base(key(tool)) === base(typed)
    if (exact || (typed.length > 2 && key(tool).startsWith(typed))) names.forEach((name, i) => add(name, (exact ? 2 : 4) + i / 10, tool))
  }
  if (!found.size && typed.length > 3) {
    const allowed = typed.length > 7 ? 2 : 1
    const near = (name: string, candidate: string, via?: string) => {
      // People rarely miss the first letter, and in a short word only swapped letters are a safe guess (JSON is not Jison).
      if (typed.length < 5 ? letters(typed) !== letters(candidate) : typed[0] !== candidate[0]) return
      const distance = typos(typed, candidate); if (distance <= allowed) add(name, distance, via)
    }
    for (const entry of entries) { near(entry.name, entry.key); entry.aliases.forEach(alias => near(entry.name, alias.key, alias.text)) }
    for (const [tool, names] of Object.entries(tools)) names.forEach(name => near(name, key(tool), tool))
  }
  return [...found].sort(([a, x], [b, y]) => x.rank - y.rank || place(a) - place(b) || a.localeCompare(b)).slice(0, limit).map(([name, { via }]) => ({ name, via }))
}

// Letters missing, added, wrong or swapped with their neighbour.
function typos(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return Infinity
  let before: number[] = []
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1)
    }
    before = row; row = next
  }
  return row[b.length]
}

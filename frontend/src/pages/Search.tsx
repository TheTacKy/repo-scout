import { useState, useEffect, useRef } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import type { UserProfile, Repository, IssueState, IssueStates, MatchResponse, IssuesResponse } from '../types'
import Cookies from 'js-cookie'
import Project, { ProjectPlaceholder } from '../components/Project'
import Pagination from '../components/Pagination'
import Summits, { Signs } from '../components/Summits'
import Flight from '../components/Flight'
import { ArrowIcon } from '../components/Icons'
import { findLanguage } from '../languages'
import LanguageAutocomplete, { MAX_LANGUAGES } from '../components/LanguageAutocomplete'

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const SIZE = 12
const guide = 'https://opensource.guide/how-to-contribute/'
const defaults: UserProfile = { tech_stack: [], interests: '' }
const examples = ['Game engines', 'Note-taking apps', 'Data visualization']
function readProfile(saved: unknown): UserProfile | null {
  if (!saved || typeof saved !== 'object' || !('tech_stack' in saved) || !Array.isArray(saved.tech_stack) || !saved.tech_stack.every((x: unknown) => typeof x === 'string') || !('interests' in saved) || typeof saved.interests !== 'string') return null
  // Older versions offered names GitHub does not use, such as Bash.
  const languages = saved.tech_stack.map((x: string) => findLanguage(x)).filter((x: string | undefined) => x !== undefined)
  return { tech_stack: [...new Set<string>(languages)].slice(0, MAX_LANGUAGES), interests: saved.interests }
}
function initialProfile(): UserProfile {
  try { return readProfile(JSON.parse(Cookies.get('formData') || 'null')) ?? defaults } catch { return defaults }
}

// Every search is a step in the browser history and keeps its results, so Back and Forward show them at once.
interface Run { profile: UserProfile; loading: boolean; error: string | null; repos: Repository[] | null; page: number; issueStates: IssueStates }

export default function Search() {
  const [formData, setFormData] = useState(initialProfile)
  const [runs, setRuns] = useState<Record<number, Run>>({})
  // Null shows the front page.
  const [current, setCurrent] = useState<number | null>(null)
  const known = useRef(new Set<number>())
  const controllers = useRef(new Set<AbortController>())
  const pending = useRef(new Set<string>())
  const interestsRef = useRef<HTMLTextAreaElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const resultsRef = useRef<HTMLHeadingElement>(null)
  const run = current === null ? undefined : runs[current]
  const { loading = false, error = null, repos = null, page = 1, issueStates = {} } = run ?? {}
  const started = run !== undefined

  const update = (id: number, change: (run: Run) => Partial<Run>) => setRuns(prev => prev[id] ? { ...prev, [id]: { ...prev[id], ...change(prev[id]) } } : prev)
  const loadIssues = async (id: number, candidates: Repository[], states: IssueStates, retry = false) => {
    const missing = candidates.filter(repo => !repo.issuesLoaded && !pending.current.has(`${id} ${repo.full_name}`) && (retry || !states[repo.full_name]))
    if (!missing.length) return
    const names = new Set(missing.map(repo => repo.full_name))
    const mark = (state: (name: string) => IssueState) => update(id, run => ({ issueStates: { ...run.issueStates, ...Object.fromEntries([...names].map(name => [name, state(name)])) } }))
    names.forEach(name => pending.current.add(`${id} ${name}`))
    mark(() => 'loading')
    const controller = new AbortController()
    controllers.current.add(controller)
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(`${API}/issues/batch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ repositories: [...names] }) })
      if (!response.ok) throw new Error('Issue request failed')
      const data: IssuesResponse = await response.json()
      update(id, run => ({ repos: run.repos?.map(repo => { const issues = names.has(repo.full_name) ? data.issues?.[repo.full_name] : undefined; return Array.isArray(issues) ? { ...repo, issues, issuesLoaded: true } : repo }) ?? null }))
      mark(name => Array.isArray(data.issues?.[name]) ? 'done' : 'error')
    } catch {
      mark(() => 'error')
    } finally {
      clearTimeout(timer)
      controllers.current.delete(controller)
      names.forEach(name => pending.current.delete(`${id} ${name}`))
    }
  }
  const start = async (id: number, profile: UserProfile) => {
    known.current.add(id)
    setRuns(prev => ({ ...prev, [id]: { profile, loading: true, error: null, repos: null, page: 1, issueStates: {} } }))
    setCurrent(id)
    const controller = new AbortController()
    controllers.current.add(controller)
    const timer = setTimeout(() => controller.abort(), 30000)
    const began = performance.now()
    try {
      const response = await fetch(`${API}/match?include_issues=false`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify(profile) })
      if (!response.ok) {
        const failure = await response.json().catch(() => null)
        throw new Error(failure?.detail || 'The search didn’t finish. Please try again.')
      }
      const data: MatchResponse = await response.json()
      if (!Array.isArray(data.recommendations)) throw new Error('The search didn’t finish. Please try again.')
      const next = data.recommendations.map(repo => ({ ...repo, issues: [], issuesLoaded: false }))
      update(id, () => ({ repos: next, loading: false }))
      console.log(`[FRONTEND] repositories_received total_time=${((performance.now() - began) / 1000).toFixed(4)}s`)
      void loadIssues(id, next.slice(0, SIZE), {})
    } catch (err) {
      const message = err instanceof Error && err.name === 'AbortError' ? 'It took too long. Try again, or describe something more specific.' : err instanceof Error ? err.message : 'The search didn’t finish. Please try again.'
      update(id, () => ({ error: message, loading: false }))
    } finally {
      clearTimeout(timer)
      controllers.current.delete(controller)
    }
  }
  const search = (profile: UserProfile) => {
    const blank = !profile.interests.trim()
    interestsRef.current?.setCustomValidity(blank ? 'Say what you want to work on.' : '')
    if (blank) { interestsRef.current?.reportValidity(); return }
    const id = Math.max(Date.now(), ...[...known.current].map(used => used + 1))
    // Repeating the search on screen replaces it, so Back never shows the same search twice in a row.
    const repeated = run && JSON.stringify(run.profile) === JSON.stringify(profile)
    window.history[repeated ? 'replaceState' : 'pushState']({ search: id, profile }, '')
    void start(id, profile)
  }

  useEffect(() => { Cookies.set('formData', JSON.stringify(formData), { expires: 7 }) }, [formData])
  useEffect(() => {
    if (window.history.state?.search) window.history.replaceState(null, '') // A reload starts on the front page.
    const active = controllers.current
    return () => active.forEach(controller => controller.abort())
  }, [])
  useEffect(() => {
    const navigate = (e: PopStateEvent) => {
      const id: unknown = e.state?.search
      const profile = readProfile(e.state?.profile)
      if (typeof id !== 'number' || !profile) setCurrent(null)
      else {
        setFormData(profile)
        if (known.current.has(id)) setCurrent(id)
        else void start(id, profile) // From before a reload, so its results are gone.
      }
      window.scrollTo(0, 0)
      mainRef.current?.focus({ preventScroll: true })
    }
    const goBack = (e: globalThis.KeyboardEvent) => {
      const typing = e.target instanceof Element && e.target.closest('input, textarea, .chips')
      if (!started || e.key !== 'Backspace' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || typing) return
      e.preventDefault()
      window.history.back()
    }
    window.addEventListener('popstate', navigate)
    window.addEventListener('keydown', goBack)
    return () => { window.removeEventListener('popstate', navigate); window.removeEventListener('keydown', goBack) }
  })
  // In-page, so the current search stays in the history. New tabs and windows still work as usual.
  const goToFront = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (started) { window.history.pushState(null, ''); setCurrent(null) }
    window.scrollTo(0, 0)
  }
  const changePage = (next: number) => {
    if (!repos || current === null) return
    update(current, () => ({ page: next }))
    void loadIssues(current, repos.slice((next - 1) * SIZE, next * SIZE), issueStates)
    // Take keyboard and screen reader users to the top of the new page too.
    resultsRef.current?.focus({ preventScroll: true })
    resultsRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const submitOnEnter = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() }
  }
  // The pressed button disappears when the search starts, so keep keyboard focus next to the results.
  const searchFromPage = (profile: UserProfile) => {
    mainRef.current?.focus({ preventScroll: true })
    search(profile)
  }
  const tryExample = (interests: string) => {
    window.scrollTo(0, 0) // On a phone the lower signs are far from where the results start.
    const profile = { ...formData, interests }
    setFormData(profile)
    searchFromPage(profile)
  }
  const count = repos?.length ?? 0
  const flying = loading && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const summary = loading ? 'Searching GitHub. This takes a few seconds.' : !repos ? '' : count ? `${count} ${count === 1 ? 'project' : 'projects'}` : 'No projects matched'

  return (
    <div className={started && !flying ? 'page' : 'page home'}>
      <header className="search">
        <div className="masthead">
          <a href="/" className="wordmark" onClick={goToFront}>Repo Scout</a>
          <a href={guide} target="_blank" rel="noreferrer">Beginner’s guide<span className="visually-hidden"> to open source (opens in a new tab)</span></a>
        </div>
        <form onSubmit={e => { e.preventDefault(); if (!loading) search(formData) }}>
          <h1><label htmlFor="interests">What do you want to work on?</label></h1>
          <div className="search-bar">
            <textarea ref={interestsRef} id="interests" rows={1} maxLength={2000} required value={formData.interests} onKeyDown={submitOnEnter} onChange={e => { e.target.setCustomValidity(''); setFormData(prev => ({ ...prev, interests: e.target.value })) }} placeholder="A topic, a game, a tool you wish existed" />
            <button type="submit" disabled={loading}>{loading ? 'Searching' : 'Find projects'}<ArrowIcon /></button>
          </div>
          <LanguageAutocomplete value={formData.tech_stack} onChange={tech_stack => setFormData(prev => ({ ...prev, tech_stack }))} />
        </form>
      </header>

      <main ref={mainRef} tabIndex={-1}>
        <p role="status" className="visually-hidden">{started ? summary : ''}</p>
        {started && error && <div role="alert" className="error">
          <p><strong>The search didn’t work.</strong> {error}</p>
          {run && <button className="button" onClick={() => searchFromPage(run.profile)}>Search again</button>}
        </div>}

        {!started && <Summits examples={examples} onPick={tryExample} />}

        {flying && <section className="summits" aria-label="Results" aria-busy="true"><h2>{summary}</h2><Signs examples={examples} hidden /></section>}
        {started && <Flight key={current} loading={flying} arrived={count > 0} />}

        {started && !flying && (loading || repos) && <section aria-label="Results" aria-busy={loading}>
          <h2 ref={resultsRef} tabIndex={-1} className="results-heading">{summary}</h2>
          {loading && <ul>{[0, 1, 2, 3].map(i => <ProjectPlaceholder key={i} />)}</ul>}
          {repos && !count && <div className="empty">
            <p>Try fewer or broader words{run?.profile.tech_stack.length ? ', or remove a language' : ''}. Only active projects with open issues and at least 10 stars are included.</p>
            <button className="button" onClick={() => interestsRef.current?.focus()}>Change the search</button>
          </div>}
          {repos && count > 0 && <>
            <ul>{repos.slice((page - 1) * SIZE, page * SIZE).map(repo => <Project key={repo.full_name} repo={repo} issueState={issueStates[repo.full_name]} onRetry={() => { if (current !== null) void loadIssues(current, [repo], issueStates, true) }} />)}</ul>
            <Pagination page={page} pages={Math.ceil(count / SIZE)} onChange={changePage} />
          </>}
        </section>}
      </main>
      <footer>
        <p>New to open source? Read <a href={guide} target="_blank" rel="noreferrer">How to Contribute to Open Source<span className="visually-hidden"> (opens in a new tab)</span></a> from GitHub’s Open Source Guides, then practise with <a href="https://github.com/firstcontributions/first-contributions" target="_blank" rel="noreferrer">First Contributions<span className="visually-hidden"> (opens in a new tab)</span></a>.</p>
        <p>Projects come from GitHub search. An AI model helps put them in order.</p>
      </footer>
    </div>
  )
}

import { useState, useEffect, useRef } from 'react'
import type { KeyboardEvent } from 'react'
import type { UserProfile, Repository, IssueStates, MatchResponse, IssuesResponse } from '../types'
import Cookies from 'js-cookie'
import Project, { ProjectPlaceholder } from '../components/Project'
import Pagination from '../components/Pagination'
import Summits from '../components/Summits'
import { ArrowIcon } from '../components/Icons'
import { findLanguage } from '../languages'
import LanguageAutocomplete, { MAX_LANGUAGES } from '../components/LanguageAutocomplete'

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const SIZE = 12
const guide = 'https://opensource.guide/how-to-contribute/'
const defaults: UserProfile = { tech_stack: [], interests: '' }
const examples = ['Accessible web apps', 'Tools for game developers', 'Python for climate science']
function initialProfile(): UserProfile {
  try {
    const saved: unknown = JSON.parse(Cookies.get('formData') || 'null')
    if (saved && typeof saved === 'object' && 'tech_stack' in saved && Array.isArray(saved.tech_stack) && saved.tech_stack.every((x: unknown) => typeof x === 'string') && 'interests' in saved && typeof saved.interests === 'string') {
      // Older versions offered names GitHub does not use, such as Bash.
      const languages = saved.tech_stack.map((x: string) => findLanguage(x)).filter((x: string | undefined) => x !== undefined)
      return { tech_stack: [...new Set<string>(languages)].slice(0, MAX_LANGUAGES), interests: saved.interests }
    }
  } catch { /* Ignore outdated saved preferences. */ }
  return defaults
}
export default function Search() {
  const [formData, setFormData] = useState(initialProfile)
  const [submitted, setSubmitted] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [repos, setRepos] = useState<Repository[] | null>(null)
  const [page, setPage] = useState(1)
  const [issueStates, setIssueStates] = useState<IssueStates>({})
  const generation = useRef(0)
  const controllers = useRef(new Set<AbortController>())
  const pending = useRef(new Set<string>())
  const interestsRef = useRef<HTMLTextAreaElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const resultsRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => { Cookies.set('formData', JSON.stringify(formData), { expires: 7 }) }, [formData])
  useEffect(() => {
    const active = controllers.current
    return () => { generation.current += 1; active.forEach(controller => controller.abort()) }
  }, [])
  const loadIssues = async (candidates: Repository[], id: number, retry = false) => {
    const missing = candidates.filter(repo => !repo.issuesLoaded && !pending.current.has(repo.full_name) && (retry || !issueStates[repo.full_name]))
    if (!missing.length) return
    const names = new Set(missing.map(repo => repo.full_name))
    names.forEach(name => pending.current.add(name))
    setIssueStates(prev => ({ ...prev, ...Object.fromEntries([...names].map(name => [name, 'loading'])) }))
    const controller = new AbortController()
    controllers.current.add(controller)
    const timer = setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(`${API}/issues/batch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify({ repositories: [...names] }) })
      if (!response.ok) throw new Error('Issue request failed')
      const data: IssuesResponse = await response.json()
      if (id !== generation.current) return
      setRepos(prev => prev?.map(repo => names.has(repo.full_name) && Array.isArray(data.issues?.[repo.full_name]) ? { ...repo, issues: data.issues[repo.full_name], issuesLoaded: true } : repo) ?? null)
      setIssueStates(prev => ({ ...prev, ...Object.fromEntries([...names].map(name => [name, Array.isArray(data.issues?.[name]) ? 'done' : 'error'])) }))
    } catch {
      if (id === generation.current) setIssueStates(prev => ({ ...prev, ...Object.fromEntries([...names].map(name => [name, 'error'])) }))
    } finally {
      clearTimeout(timer)
      controllers.current.delete(controller)
      if (id === generation.current) names.forEach(name => pending.current.delete(name))
    }
  }
  const search = async (profile: UserProfile) => {
    const blank = !profile.interests.trim()
    interestsRef.current?.setCustomValidity(blank ? 'Say what you want to work on.' : '')
    if (blank) { interestsRef.current?.reportValidity(); return }
    controllers.current.forEach(controller => controller.abort())
    pending.current.clear()
    const id = ++generation.current
    const snapshot = { ...profile, tech_stack: [...profile.tech_stack] }
    setSubmitted(snapshot); setLoading(true); setError(null); setRepos(null); setPage(1); setIssueStates({})
    const controller = new AbortController()
    controllers.current.add(controller)
    const timer = setTimeout(() => controller.abort(), 30000)
    const started = performance.now()
    try {
      const response = await fetch(`${API}/match?include_issues=false`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal, body: JSON.stringify(snapshot) })
      if (!response.ok) {
        const failure = await response.json().catch(() => null)
        throw new Error(failure?.detail || 'The search didn’t finish. Please try again.')
      }
      const data: MatchResponse = await response.json()
      if (!Array.isArray(data.recommendations)) throw new Error('The search didn’t finish. Please try again.')
      if (id !== generation.current) return
      const next = data.recommendations.map(repo => ({ ...repo, issues: [], issuesLoaded: false }))
      setRepos(next); setLoading(false)
      console.log(`[FRONTEND] repositories_received total_time=${((performance.now() - started) / 1000).toFixed(4)}s`)
      void loadIssues(next.slice(0, SIZE), id, true)
    } catch (err) {
      if (id === generation.current) setError(err instanceof Error && err.name === 'AbortError' ? 'It took too long. Try again, or describe something more specific.' : err instanceof Error ? err.message : 'The search didn’t finish. Please try again.')
    } finally {
      clearTimeout(timer); controllers.current.delete(controller)
      if (id === generation.current) setLoading(false)
    }
  }
  const changePage = (next: number) => {
    if (!repos) return
    setPage(next)
    void loadIssues(repos.slice((next - 1) * SIZE, next * SIZE), generation.current)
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
    void search(profile)
  }
  const tryExample = (interests: string) => {
    const profile = { ...formData, interests }
    setFormData(profile)
    searchFromPage(profile)
  }
  const started = submitted !== null
  const count = repos?.length ?? 0
  const summary = loading ? 'Searching GitHub. This takes a few seconds.' : !repos ? '' : count ? `${count} ${count === 1 ? 'project' : 'projects'}, those with open issues first` : 'No projects matched'

  return (
    <div className={started ? 'page has-results' : 'page home'}>
      <header className="search">
        <div className="masthead">
          <a href="/" className="wordmark">Repo Scout</a>
          <a href={guide} target="_blank" rel="noreferrer">Your first contribution<span className="visually-hidden"> (guide, opens in a new tab)</span></a>
        </div>
        <form onSubmit={e => { e.preventDefault(); if (!loading) void search(formData) }}>
          <h1><label htmlFor="interests">What do you want to work on?</label></h1>
          <div className="search-bar">
            <textarea ref={interestsRef} id="interests" rows={1} maxLength={2000} required value={formData.interests} onKeyDown={submitOnEnter} onChange={e => { e.target.setCustomValidity(''); setFormData(prev => ({ ...prev, interests: e.target.value })) }} placeholder="A topic, a game, a tool you wish existed" />
            <button type="submit" disabled={loading}>{loading ? 'Searching' : 'Find projects'}<ArrowIcon /></button>
          </div>
          <LanguageAutocomplete value={formData.tech_stack} onChange={tech_stack => setFormData(prev => ({ ...prev, tech_stack }))} />
        </form>
      </header>

      <main ref={mainRef} tabIndex={-1}>
        <p role="status" className="visually-hidden">{summary}</p>
        {error && <div role="alert" className="error">
          <p><strong>The search didn’t work.</strong> {error}</p>
          {submitted && <button className="button" onClick={() => searchFromPage(submitted)}>Search again</button>}
        </div>}

        {!started && <Summits examples={examples} onPick={tryExample} />}

        {(loading || repos) && <section aria-label="Results" aria-busy={loading}>
          <h2 ref={resultsRef} tabIndex={-1} className="results-heading">{summary}</h2>
          {loading && <ul>{[0, 1, 2, 3].map(i => <ProjectPlaceholder key={i} />)}</ul>}
          {repos && !count && <div className="empty">
            <p>Try fewer or broader words{submitted?.tech_stack.length ? ', or remove a language' : ''}. Only projects updated in the last six months are included.</p>
            <button className="button" onClick={() => interestsRef.current?.focus()}>Change the search</button>
          </div>}
          {repos && count > 0 && <>
            <ul>{repos.slice((page - 1) * SIZE, page * SIZE).map(repo => <Project key={repo.full_name} repo={repo} issueState={issueStates[repo.full_name]} onRetry={() => loadIssues([repo], generation.current, true)} />)}</ul>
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

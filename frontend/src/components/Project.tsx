import type { MouseEvent } from 'react'
import type { Issue, IssueState, Repository } from '../types'
import { ArrowIcon, ChevronIcon, StarIcon } from './Icons'

const VISIBLE_ISSUES = 3
const stars = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

const IssueLink = ({ issue }: { issue: Issue }) => <li>
  <a className="issue" href={issue.url} target="_blank" rel="noreferrer">
    <span className="issue-number">#{issue.number}</span>
    <span className="issue-title">{issue.title}{issue.good_first_issue && <> <span className="good-first">Good first issue</span></>}</span>
    <ArrowIcon />
  </a>
</li>

function Issues({ repo, state, onRetry }: { repo: Repository; state?: IssueState; onRetry: () => void }) {
  // The button disappears while the issues reload, so keep keyboard focus on this project.
  const retry = (e: MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.closest('.project')?.querySelector<HTMLElement>('.sign')?.focus()
    onRetry()
  }
  if (state === 'error') return <p className="note">The issues didn’t load. <button className="text-button" onClick={retry}>Try again</button></p>
  if (!repo.issuesLoaded) return <div className="placeholder-lines"><span className="visually-hidden">Loading issues</span><i /><i /><i /></div>
  if (!repo.issues.length) return <p className="note">No open issues right now.</p>
  const hidden = repo.issues.slice(VISIBLE_ISSUES)
  return <>
    <ul>{repo.issues.slice(0, VISIBLE_ISSUES).map(issue => <IssueLink key={issue.number} issue={issue} />)}</ul>
    {hidden.length > 0 && <details>
      <summary>{hidden.length} more {hidden.length === 1 ? 'issue' : 'issues'} <ChevronIcon /></summary>
      <ul>{hidden.map(issue => <IssueLink key={issue.number} issue={issue} />)}</ul>
    </details>}
  </>
}

export default function Project({ repo, issueState, onRetry }: { repo: Repository; issueState?: IssueState; onRetry: () => void }) {
  return (
    <li className="project">
      <div>
        <h3><a className="sign" href={repo.url} target="_blank" rel="noreferrer"><span>{repo.name}</span></a></h3>
        <p className="description">{repo.description}</p>
        <p className="facts">
          {repo.language !== 'Unknown' && <span>{repo.language}</span>}
          <span aria-label={`${repo.stars} stars`} role="img"><StarIcon />{stars.format(repo.stars)}</span>
          <span className="owner">by {repo.full_name.split('/')[0]}</span>
        </p>
      </div>
      <div><Issues repo={repo} state={issueState} onRetry={onRetry} /></div>
    </li>
  )
}

export const ProjectPlaceholder = () => <li className="project" aria-hidden="true">
  <div><div className="sign placeholder-sign"><span /></div><div className="placeholder-lines"><i /><i /></div></div>
  <div className="placeholder-lines"><i /><i /><i /></div>
</li>

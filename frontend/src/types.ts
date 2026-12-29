// Wire types follow the backend recommendation and issue serializers.
export interface UserProfile {
  tech_stack: string[]
  interests: string
}
export interface Issue {
  title: string
  url: string
  number: number
  state: string
  good_first_issue: boolean
}
export interface Repository {
  name: string
  full_name: string
  url: string
  stars: number
  description: string
  language: string
  topics: string[]
  issues: Issue[]
  issues_count: number
  issuesLoaded?: boolean
}
export type IssueState = 'loading' | 'done' | 'error'
export type IssueStates = Record<string, IssueState>
export interface MatchResponse { recommendations: Repository[] }
export interface IssuesResponse { issues?: Record<string, Issue[]> }

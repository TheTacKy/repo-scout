// Wire types follow the backend recommendation and issue serializers.
export interface UserProfile {
  tech_stack: string[]
  interests: string
  skill_level: string
  open_source_experience: string
}
export interface Issue {
  title: string
  url: string
  number: number
  state: string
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
export interface PaginationData {
  total_pages: number
  total_repos: number
  current_page: number
}
export type IssueState = 'loading' | 'done' | 'error'
export type IssueStates = Record<string, IssueState>
export interface MatchResponse { recommendations: Repository[] }
export interface IssuesResponse { issues?: Record<string, Issue[]> }

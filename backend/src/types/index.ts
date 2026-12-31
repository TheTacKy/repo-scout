export interface UserProfile {
  tech_stack: string[];
  interests: string;
}

export interface Persona {
  stack: string[];
  interests: string;
  extracted_keywords: string[];
}

export interface GitHubLabel { name?: string }

export interface GitHubIssue {
  title?: string;
  html_url?: string;
  number?: number;
  state?: string;
  labels?: GitHubLabel[];
  pull_request?: unknown;
}

export interface GitHubRepo {
  id: number;
  /** The same project's id in GitHub's GraphQL API. */
  node_id?: string;
  name: string;
  full_name: string;
  html_url: string;
  stargazers_count: number;
  description?: string | null;
  language?: string | null;
  topics?: string[];
  archived?: boolean;
  private?: boolean;
  disabled?: boolean;
  fork?: boolean;
  is_template?: boolean;
  updated_at?: string;
  /** When code was last pushed. Stars and comments change updated_at, but not this. */
  pushed_at?: string;
  has_issues?: boolean;
  /** Includes open pull requests. */
  open_issues_count?: number;
  owner: { login: string };
}

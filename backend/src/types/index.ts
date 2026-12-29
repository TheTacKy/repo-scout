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
  name: string;
  full_name: string;
  html_url: string;
  stargazers_count: number;
  description?: string | null;
  language?: string | null;
  topics?: string[];
  archived?: boolean;
  private?: boolean;
  updated_at?: string;
  has_issues?: boolean;
  /** Includes open pull requests. */
  open_issues_count?: number;
  owner: { login: string };
}

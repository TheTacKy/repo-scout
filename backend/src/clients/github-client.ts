import { GitHubSearchError } from "./github-search-error.js";
import { createHash } from "node:crypto";
import { Agent, request } from "undici";
import { getJson, setJson } from "./redis-client.js";
import { config } from "../config/environment.js";
import type { GitHubIssue, GitHubRepo } from "../types/index.js";

const agent = new Agent({ connections: 20, connect: { timeout: 2_000 } });
const headers: Record<string, string> = {
  Accept: "application/vnd.github+json",
  "User-Agent": "Repo-Scout",
  ...(config.githubToken ? { Authorization: `Bearer ${config.githubToken}` } : {}),
};

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function githubRequest<T>(url: string, timeout: number, body?: unknown): Promise<{ status: number; data: T; responseHeaders: Record<string, string | string[] | undefined> }> {
  const response = await request(url, {
    method: body ? "POST" : "GET",
    headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
    dispatcher: agent,
    headersTimeout: timeout,
    bodyTimeout: timeout,
    signal: AbortSignal.timeout(timeout),
  });
  const data = await response.body.json() as T;
  return { status: response.statusCode, data, responseHeaders: response.headers };
}

export async function searchRepositories(query: string, perPage = 50): Promise<GitHubRepo[]> {
  console.log(`[GITHUB_API] search query=${query}`);
  const cacheKey = `v2:github-search:${digest(`${query}:${perPage}`)}`;
  const cached = await getJson<GitHubRepo[]>(cacheKey);
  if (cached) return cached;

  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&per_page=${perPage}`;
  const started = performance.now();
  try {
    const response = await githubRequest<{ items?: GitHubRepo[]; total_count?: number }>(url, 8_000);
    console.log(`[GITHUB_API] search_repositories status=${response.status} time=${secondsSince(started)}s`);
    if (response.status === 401) {
      throw new GitHubSearchError("GitHub authentication failed. Check the backend GITHUB_TOKEN.", "GITHUB_AUTH_FAILED");
    }
    if (response.status === 403 || response.status === 429) {
      throw new GitHubSearchError("GitHub search is unavailable or rate-limited. Please try again shortly.", "GITHUB_SEARCH_UNAVAILABLE", 503);
    }
    if (response.status !== 200 || !Array.isArray(response.data.items)) {
      throw new GitHubSearchError(`GitHub repository search failed (HTTP ${response.status}). Please try again.`, "GITHUB_SEARCH_FAILED");
    }
    const items = response.data.items;
    console.log(`[GITHUB_API] repository_search results=${items.length} total=${response.data.total_count ?? 0}`);
    await setJson(cacheKey, items, 1_200);
    return items;
  } catch (error) {
    if (error instanceof GitHubSearchError) throw error;
    console.log(`[GITHUB_API] repository_search failed after ${secondsSince(started)}s`);
    throw new GitHubSearchError("Could not reach GitHub in time. Please try again.", "GITHUB_CONNECTION_FAILED", 503);
  }
}

export async function getOpenIssues(owner: string, repo: string): Promise<GitHubIssue[]> {
  const cacheKey = `v1:issues:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = await getJson<GitHubIssue[]>(cacheKey);
  if (cached) return cached;
  const load = (count: number) => githubRequest<GitHubIssue[]>(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=${count}&sort=updated&direction=desc`, 5_000);
  const isIssue = (item: GitHubIssue) => !("pull_request" in item);
  const response = await load(20);
  // Moved, missing, disabled or blocked: trying again would not help, so there is nothing to show.
  if ([301, 404, 410, 451].includes(response.status)) return [];
  if (response.status !== 200 || !Array.isArray(response.data)) {
    throw new Error(`GitHub issue request failed (HTTP ${response.status})`);
  }
  let issues = response.data.filter(isIssue);
  // GitHub mixes pull requests in. In a busy project they can push nearly all issues off the first page.
  if (response.data.length === 20 && issues.length < 5) {
    const more = await load(100).catch(() => null);
    if (more?.status === 200 && Array.isArray(more.data)) issues = more.data.filter(isIssue);
    else if (issues.length) {
      console.log(`[GITHUB_API] issues second page status=${more?.status ?? "failed"}, showing the first`);
      return issues; // Better than nothing, but not worth keeping.
    } else throw new Error("GitHub issue request failed (second page)");
  }
  await setJson(cacheKey, issues, 600);
  return issues;
}

/**
 * Counts open issues without pull requests, by repository id. One request covers up to 100 repositories.
 * Null if GitHub cannot say, for example without a token. A repository it says nothing about is left out.
 */
export async function countOpenIssues(repos: GitHubRepo[]): Promise<Map<number, number> | null> {
  const ids = repos.flatMap((repo) => repo.node_id ?? []).slice(0, 100).sort();
  if (!config.githubToken || !ids.length) return null;
  const cacheKey = `v1:issue-counts:${digest(ids.join())}`;
  const cached = await getJson<[number, number][]>(cacheKey);
  if (cached) return new Map(cached);
  const started = performance.now();
  try {
    const query = "query($ids:[ID!]!){nodes(ids:$ids){... on Repository{databaseId issues(states:OPEN){totalCount}}}}";
    type Node = { databaseId?: number; issues?: { totalCount: number } } | null;
    const response = await githubRequest<{ data?: { nodes?: Node[] }; errors?: { type?: string }[] }>("https://api.github.com/graphql", 4_000, { query, variables: { ids } });
    const nodes = response.data.data?.nodes;
    console.log(`[GITHUB_API] count_open_issues status=${response.status} error=${response.data.errors?.[0]?.type ?? "none"} time=${secondsSince(started)}s`);
    if (response.status !== 200 || !Array.isArray(nodes)) return null;
    const counts = nodes.flatMap((node): [number, number][] => node?.databaseId && node.issues ? [[node.databaseId, node.issues.totalCount]] : []);
    await setJson(cacheKey, counts, 1_200);
    return new Map(counts);
  } catch {
    console.log(`[GITHUB_API] count_open_issues failed after ${secondsSince(started)}s`);
    return null;
  }
}

function secondsSince(started: number): string {
  return ((performance.now() - started) / 1_000).toFixed(2);
}

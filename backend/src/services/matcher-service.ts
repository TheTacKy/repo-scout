import { extractKeywords } from "./keyword-service.js";
import { fetchIssues, mapWithConcurrency } from "./issue-service.js";
import { rankRepos } from "./ranking-service.js";
import { generateRecommendations } from "./recommendation-service.js";
import { findRepos, isEstablished } from "./repository-service.js";
import type { GitHubIssue, GitHubRepo, Persona, UserProfile } from "../types/index.js";

const elapsed = (started: number) => ((performance.now() - started) / 1_000).toFixed(4);

// Visitors come to find something to work on, in a project other people use. The sort is stable, so each group keeps its ranked order.
function openIssuesFirst(repos: GitHubRepo[]): GitHubRepo[] {
  const hasIssues = (repo: GitHubRepo) => repo.has_issues !== false && (repo.open_issues_count ?? 0) > 0;
  const tier = (repo: GitHubRepo) => 2 * Number(hasIssues(repo)) + Number(isEstablished(repo));
  return [...repos].sort((a, b) => tier(b) - tier(a));
}

export async function runMatcher(profile: UserProfile, includeIssues = true) {
  const totalStarted = performance.now();
  let started = performance.now();
  const keywords = extractKeywords(profile.interests || "open source");
  console.log(`[MATCHER] keyword_extraction total_time=${elapsed(started)}s`);

  const persona: Persona = {
    stack: profile.tech_stack,
    interests: profile.interests,
    extracted_keywords: keywords,
  };

  started = performance.now();
  const repos = await findRepos(persona);
  console.log(`[MATCHER] repository_search total_time=${elapsed(started)}s returned=${repos.length}`);

  started = performance.now();
  const rankedRepos = openIssuesFirst(await rankRepos(repos, persona)).slice(0, 50);
  console.log(`[MATCHER] repository_ranking total_time=${elapsed(started)}s returned=${rankedRepos.length}`);

  const issues = new Map<string, GitHubIssue[]>();
  if (includeIssues && rankedRepos.length) {
    const results = await mapWithConcurrency(rankedRepos, 20, (repo) => fetchIssues(repo).catch(() => []));
    rankedRepos.forEach((repo, index) => issues.set(repo.full_name, results[index] ?? []));
  }

  started = performance.now();
  const recommendations = generateRecommendations(rankedRepos, issues);
  console.log(`[MATCHER] serialization total_time=${elapsed(started)}s`);
  console.log(`[MATCHER] complete total_time=${elapsed(totalStarted)}s`);
  return {
    recommendations,
    pagination: {
      current_page: 1,
      total_pages: Math.ceil(rankedRepos.length / 12),
      repos_per_page: 12,
      total_repos: rankedRepos.length,
    },
  };
}

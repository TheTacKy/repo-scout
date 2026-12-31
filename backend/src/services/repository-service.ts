import { countOpenIssues, searchRepositories } from "../clients/github-client.js";
import type { GitHubRepo, Persona } from "../types/index.js";
import { mapWithConcurrency } from "./issue-service.js";

const MAX_KEYWORDS = 3;
const MAX_REPOS_PER_SEARCH = 30;
// GitHub allows 30 searches a minute for the whole app, so one visitor's search may use only a few.
const MAX_SEARCHES = 6;
/** No project with fewer stars, or without new code for longer, is ever shown. */
const MIN_STARS = 10;
const ACTIVE_DAYS = 180;
/** One page of results. With this many established projects, smaller ones are left out. */
const ENOUGH = 12;
const ESTABLISHED_STARS = 50;

// These say "some software" rather than what it is about, so projects on the topic often leave them out.
const GENERIC_WORDS = new Set(["app", "apps", "application", "applications", "developer", "developers", "development", "library", "libraries", "platform", "platforms", "program", "programs", "software", "tool", "tools", "website", "websites"]);
// Only names that are not also everyday words, such as Go.
const LANGUAGE_NAMES = new Set(["c#", "c++", "dart", "elixir", "haskell", "java", "javascript", "kotlin", "lua", "php", "python", "ruby", "rust", "typescript"]);

export const isEstablished = (repo: GitHubRepo) => (repo.stargazers_count ?? 0) >= ESTABLISHED_STARS;

export async function findRepos(persona: Persona): Promise<GitHubRepo[]> {
  const languages = new Set(persona.stack.map((language) => language.trim().toLowerCase()).filter(Boolean));
  const topics = persona.extracted_keywords.filter((keyword) => !LANGUAGE_NAMES.has(keyword) && !GENERIC_WORDS.has(keyword));
  if (topics.length && !languages.size) {
    // "Python for climate science" asks for a language as well as a topic. Languages chosen in the form come first;
    // the ranking still sees the full text.
    for (const keyword of persona.extracted_keywords) if (LANGUAGE_NAMES.has(keyword)) languages.add(keyword);
  }
  const specific = persona.extracted_keywords.filter((keyword) => !GENERIC_WORDS.has(keyword));
  const keywords = [topics, specific, persona.extracted_keywords].find((list) => list.length)?.slice(0, MAX_KEYWORDS) ?? [];

  const pushedAfter = new Date(Date.now() - ACTIVE_DAYS * 86_400_000).toISOString().slice(0, 10);
  // GitHub combines several language qualifiers as "any of these".
  const filters = [`is:public archived:false stars:>=${MIN_STARS} pushed:>${pushedAfter}`, ...[...languages].map((language) => `language:${JSON.stringify(language)}`)].join(" ");
  const failures: Error[] = [];
  const repos = new Map<number, GitHubRepo>();
  const scores = new Map<number, number>();

  const search = async (requests: { keyword: string; query: string; bonus: number }[]) => {
    const results = await mapWithConcurrency(requests, 3, async ({ query }) => {
      try {
        return await searchRepositories(`${query} ${filters}`, 50);
      } catch (error) {
        console.log(`[GITHUB_API] search failed query=${JSON.stringify(query)}: ${error instanceof Error ? error.message : String(error)}`);
        failures.push(error instanceof Error ? error : new Error(String(error)));
        return [];
      }
    });
    requests.forEach(({ keyword, bonus }, index) => {
      const accepted = (results[index] ?? []).filter((repo) => isQuality(repo, pushedAfter) && inLanguages(repo, languages))
        .sort((a, b) => b.stargazers_count - a.stargazers_count).slice(0, MAX_REPOS_PER_SEARCH);
      accepted.forEach((repo, position) => {
        repos.set(repo.id, repo);
        let score = (scores.get(repo.id) ?? 0) + MAX_REPOS_PER_SEARCH - position + bonus;
        if (`${repo.name} ${repo.description ?? ""}`.toLowerCase().includes(keyword.toLowerCase())) score += 5;
        scores.set(repo.id, score);
      });
    });
  };
  // The search counts pull requests as issues, so a project may turn out to have none to work on.
  const withIssues = async () => {
    const best = [...repos.values()]
      .sort((a, b) => Number(isEstablished(b)) - Number(isEstablished(a)) || (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || b.stargazers_count - a.stargazers_count)
      .slice(0, 100);
    const counts = await countOpenIssues(best);
    return best.filter((repo) => counts?.get(repo.id) !== 0);
  };
  const isEnough = (found: GitHubRepo[]) => found.filter(isEstablished).length >= ENOUGH;

  // The exact phrase finds close matches. Looser words with good first issues find projects that welcome newcomers.
  await search([
    ...keywords.map((keyword) => ({ keyword, query: keyword.includes(" ") ? `"${keyword}"` : keyword, bonus: 0 })),
    ...keywords.map((keyword) => ({ keyword, query: `${withoutGenericWords(keyword)} good-first-issues:>0`, bonus: 5 })),
  ]);
  const widened = keywords.filter((keyword) => keyword.includes(" ")).slice(0, MAX_SEARCHES - 2 * keywords.length);
  let found = await withIssues();
  if (!isEnough(found) && widened.length && !failures.length) {
    await search(widened.map((keyword) => ({ keyword, query: withoutGenericWords(keyword), bonus: 0 })));
    found = await withIssues();
  }

  // A failed upstream search must not masquerade as a successful empty search.
  if (!found.length && failures.length) throw failures[0];
  const enough = isEnough(found);
  return found.filter((repo) => !enough || isEstablished(repo)).slice(0, 50);
}

function withoutGenericWords(keyword: string): string {
  return keyword.split(" ").filter((word) => !GENERIC_WORDS.has(word)).join(" ") || keyword;
}

// Checks what the search asks for again, along with what it does not. GitHub counts open pull requests as open issues.
function isQuality(repo: GitHubRepo, pushedAfter: string): boolean {
  if (repo.archived || repo.private || repo.disabled || repo.fork || repo.is_template) return false;
  return repo.stargazers_count >= MIN_STARS && (repo.pushed_at ?? "").slice(0, 10) > pushedAfter
    && repo.has_issues !== false && (repo.open_issues_count ?? 0) > 0;
}

function inLanguages(repo: GitHubRepo, languages: Set<string>): boolean {
  const language = (repo.language ?? "").toLowerCase();
  return !languages.size || !language || languages.has(language);
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/clients/github-client.js', () => ({ searchRepositories: vi.fn(), countOpenIssues: vi.fn() }));
import { searchRepositories } from '../src/clients/github-client.js';
import { findRepos } from '../src/services/repository-service.js';
import { GitHubSearchError } from '../src/clients/github-search-error.js';
import type { GitHubRepo, Persona } from '../src/types/index.js';
const search = vi.mocked(searchRepositories);
const persona: Persona = { stack: ['Python'], interests: 'game development', extracted_keywords: ['game development'] };
const repo: GitHubRepo = { id: 1, name: 'game', full_name: 'example/game', html_url: 'https://github.com/example/game', stargazers_count: 10, open_issues_count: 3, pushed_at: new Date().toISOString(), language: 'Python', owner: { login: 'example' } };
beforeEach(() => vi.resetAllMocks());
describe('repository discovery', () => {
  it('separates qualifiers with spaces and asks for stars and recent code', async () => {
    search.mockResolvedValue([repo]);
    await expect(findRepos(persona)).resolves.toEqual([repo]);
    expect(search.mock.calls[0]![0]).toMatch(/^"game development" is:public archived:false stars:>=10 pushed:>\d{4}-\d{2}-\d{2} language:"python"$/);
  });
  it('propagates upstream failure if no repositories can be returned', async () => {
    const error = new GitHubSearchError('Unavailable', 'GITHUB_SEARCH_UNAVAILABLE', 503);
    search.mockRejectedValue(error);
    await expect(findRepos(persona)).rejects.toBe(error);
  });
  it('preserves usable partial results when another query fails', async () => {
    search.mockResolvedValueOnce([repo]).mockRejectedValueOnce(new Error('unavailable'));
    await expect(findRepos({ ...persona, extracted_keywords: ['games', 'tools'] })).resolves.toEqual([repo]);
  });
  it('does not confuse Java with JavaScript', async () => {
    search.mockResolvedValue([{ ...repo, language: 'JavaScript' }]);
    await expect(findRepos({ ...persona, stack: ['Java'] })).resolves.toEqual([]);
  });
  it('covers every distinct language in one query and merges without duplicates', async () => {
    const javascriptRepo = { ...repo, id: 2, language: 'JavaScript' };
    search.mockResolvedValueOnce([repo]).mockResolvedValue([javascriptRepo, repo]);
    const result = await findRepos({ ...persona, stack: ['Python', 'JavaScript', ' python '] });
    for (const [query] of search.mock.calls) expect(query).toMatch(/ language:"python" language:"javascript"$/);
    expect(result.map(item => item.id).sort()).toEqual([1, 2]);
  });
  it.each([1, 3, 5])('with %i languages stays within 6 GitHub searches', async (languages) => {
    search.mockResolvedValue([]);
    await findRepos({ ...persona, stack: ['a', 'b', 'c', 'd', 'e'].slice(0, languages), extracted_keywords: ['w x', 'y x', 'z x', 'v x'] });
    expect(search).toHaveBeenCalledTimes(6);
  });
  it('supports searches without a language selection', async () => {
    search.mockResolvedValue([repo]);
    await expect(findRepos({ ...persona, stack: [] })).resolves.toEqual([repo]);
    expect(search.mock.calls[0]![0]).not.toContain('language:');
  });
  it('preserves punctuation in language qualifiers', async () => {
    search.mockResolvedValue([]);
    await findRepos({ ...persona, stack: ['C++', 'C#'] });
    expect(search.mock.calls[0]![0]).toContain('language:"c++" language:"c#"');
  });

  const queries = () => search.mock.calls.map(([query]) => query.replace(/ is:public.*?pushed:>\S+/, ''));
  const projects = (count: number, stars: number, from = 1) => Array.from({ length: count }, (_, i) => ({ ...repo, id: from + i, name: `p${from + i}`, stargazers_count: stars }));

  it('also looks for projects with good first issues, without words that only say "software"', async () => {
    search.mockResolvedValue(projects(12, 50));
    await findRepos({ stack: [], interests: '', extracted_keywords: ['accessible web apps'] });
    expect(queries()).toEqual(['"accessible web apps"', 'accessible web good-first-issues:>0']);
  });
  it('widens the search when few established projects are found', async () => {
    search.mockResolvedValueOnce(projects(11, 20)).mockResolvedValueOnce([]).mockResolvedValueOnce(projects(12, 500, 100));
    const result = await findRepos({ stack: [], interests: '', extracted_keywords: ['accessible web apps'] });
    expect(queries()[2]).toBe('accessible web');
    expect(result).toHaveLength(12);
    expect(result.every(item => item.stargazers_count === 500)).toBe(true);
  });
  it('keeps small projects, after established ones, when there is little else', async () => {
    search.mockResolvedValueOnce([...projects(2, 10), ...projects(1, 90, 50)]).mockResolvedValue([]);
    expect((await findRepos({ stack: [], interests: '', extracted_keywords: ['niche topic'] })).map(item => item.id)).toEqual([50, 1, 2]);
  });
  it('does not search for a word that only says "software" next to a real topic', async () => {
    search.mockResolvedValue(projects(12, 50));
    await findRepos({ stack: [], interests: '', extracted_keywords: ['game developers', 'tools'] });
    expect(queries()).toEqual(['"game developers"', 'game good-first-issues:>0']);
  });
  it('uses a language named in the topic as a filter', async () => {
    search.mockResolvedValue(projects(12, 50));
    await findRepos({ stack: [], interests: '', extracted_keywords: ['climate science', 'python'] });
    expect(queries()).toEqual(['"climate science" language:"python"', 'climate science good-first-issues:>0 language:"python"']);
    search.mockClear();
    await findRepos({ stack: [], interests: '', extracted_keywords: ['python'] });
    expect(queries()[0]).toBe('python');
  });
  it('never lets a language named in the topic override the chosen ones', async () => {
    search.mockResolvedValue([...projects(12, 50).map(item => ({ ...item, language: 'Rust' })), { ...repo, id: 99, language: 'Python' }]);
    const result = await findRepos({ stack: ['Rust'], interests: '', extracted_keywords: ['linters', 'python'] });
    expect(queries()).toEqual(['linters language:"rust"', 'linters good-first-issues:>0 language:"rust"']);
    expect(result.map(item => item.id)).not.toContain(99);
  });
  it('searches for the language when the topic says nothing else', async () => {
    search.mockResolvedValue(projects(12, 50));
    await findRepos({ stack: [], interests: '', extracted_keywords: ['tools', 'java'] });
    expect(queries()).toEqual(['java', 'java good-first-issues:>0']);
  });
  it('does not widen the search when GitHub is failing', async () => {
    search.mockRejectedValue(new Error('unavailable'));
    await expect(findRepos({ stack: [], interests: '', extracted_keywords: ['climate science', 'ocean currents'] })).rejects.toThrow('unavailable');
    expect(search).toHaveBeenCalledTimes(4);
  });
});

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/clients/github-client.js', () => ({ searchRepositories: vi.fn(), countOpenIssues: vi.fn(), getOpenIssues: vi.fn() }));
vi.mock('../src/config/environment.js', () => ({ config: { openAiApiKey: '' } }));
import { countOpenIssues, searchRepositories } from '../src/clients/github-client.js';
import { runMatcher } from '../src/services/matcher-service.js';
import type { GitHubRepo } from '../src/types/index.js';

// GitHub is replaced by a fake that ignores every filter, so these tests prove that the app itself keeps poor projects out.
vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-15T12:00:00Z') });
afterAll(() => { vi.useRealTimers(); });
const search = vi.mocked(searchRepositories);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
let nextId = 1;
const project = (name: string, changes: Partial<GitHubRepo> = {}): GitHubRepo => ({
  id: nextId++, name, full_name: `o/${name}`, html_url: `https://github.com/o/${name}`, owner: { login: 'o' }, language: null,
  stargazers_count: 400, open_issues_count: 12, has_issues: true, pushed_at: daysAgo(3), ...changes,
});
const poor: [string, Partial<GitHubRepo>][] = [
  ['no stars', { stargazers_count: 0 }],
  ['9 stars', { stargazers_count: 9 }],
  ['no code pushed for 180 days', { pushed_at: daysAgo(180) }],
  ['no code pushed for years, but recently updated', { pushed_at: daysAgo(1500), updated_at: daysAgo(1) }],
  ['no open issues', { open_issues_count: 0 }],
  ['issues turned off', { has_issues: false }],
  ['archived', { archived: true }],
  ['disabled by GitHub', { disabled: true }],
  ['private', { private: true }],
  ['a fork', { fork: true }],
  ['a template', { is_template: true }],
];
const names = async (interests: string, tech_stack: string[] = []) =>
  (await runMatcher({ interests, tech_stack }, false)).recommendations.map((item) => item.name);

beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, 'log').mockImplementation(() => {}); });

describe('only quality projects are shown', () => {
  it.each(poor)('leaves out a project with: %s', async (reason, changes) => {
    search.mockResolvedValue([project(reason, { stargazers_count: 9000, ...changes }), project('good')]);
    expect(await names('music players')).toEqual(['good']);
  });
  it.each(poor)('shows nothing rather than a project with: %s', async (reason, changes) => {
    search.mockResolvedValue([project(reason, changes)]);
    expect(await names('music players')).toEqual([]);
  });
  it('leaves out a project whose open issues are all pull requests', async () => {
    const [trap, good, unknown] = [project('only pull requests', { stargazers_count: 9000 }), project('good'), project('GitHub says nothing')];
    search.mockResolvedValue([trap, good, unknown]);
    vi.mocked(countOpenIssues).mockResolvedValue(new Map([[trap.id, 0], [good.id, 3]]));
    expect((await names('game engines')).sort()).toEqual(['GitHub says nothing', 'good']);
  });
  it('fills up with smaller projects when better known ones have no issues', async () => {
    const known = Array.from({ length: 12 }, (_, i) => project(`known ${i}`));
    search.mockResolvedValue([...known, project('small', { stargazers_count: 49 })]);
    vi.mocked(countOpenIssues).mockResolvedValue(new Map([[known[0]!.id, 0]]));
    expect(await names('game engines')).toContain('small');
  });
  it('searches wider when the projects found have only pull requests', async () => {
    const traps = Array.from({ length: 12 }, (_, i) => project(`trap ${i}`)); const good = project('good');
    search.mockImplementation(async (query) => query.startsWith('music players') && !query.includes('good-first') ? [good] : traps);
    vi.mocked(countOpenIssues).mockResolvedValue(new Map(traps.map((trap) => [trap.id, 0])));
    expect(await names('music players')).toEqual(['good']);
  });
  it('reports a failed search instead of "nothing found" when only pull requests were found', async () => {
    const trap = project('trap');
    search.mockImplementation(async (query) => { if (query.includes('good-first')) throw new Error('GitHub is busy'); return [trap]; });
    vi.mocked(countOpenIssues).mockResolvedValue(new Map([[trap.id, 0]]));
    await expect(names('music players')).rejects.toThrow('GitHub is busy');
  });
  it('still shows projects when the issues cannot be counted', async () => {
    search.mockResolvedValue([project('good')]);
    vi.mocked(countOpenIssues).mockResolvedValue(null);
    expect(await names('game engines')).toEqual(['good']);
  });
  it('keeps small and quieter projects that still meet the bar', async () => {
    search.mockResolvedValue([project('small', { stargazers_count: 10, open_issues_count: 1, pushed_at: daysAgo(179) })]);
    expect(await names('music players')).toEqual(['small']);
  });
  it('leaves out projects under 50 stars when there is a full page of better known ones', async () => {
    const known = Array.from({ length: 12 }, (_, i) => project(`known ${i}`, { stargazers_count: 50 }));
    search.mockResolvedValue([...known, project('small', { stargazers_count: 49 })]);
    expect((await names('music players')).sort()).toEqual(known.map((item) => item.name).sort());
  });
});

const topics = [
  'Game engines', 'Note-taking apps', 'Data visualization', // the examples on the front page
  'Music players', 'Tools for game developers', 'Python for climate science',
  'Accessible web apps', 'Machine learning', 'Command line tools', 'games', 'tools', 'apps', 'python', 'C++', 'D3 charts', '3D printing',
  'I want to help with apps for blind people', 'something related to space and astronomy', 'recipe manager, meal planning, nutrition',
  'open source', 'asdfghjkl', 'éducation', '日本語', '!!!', '',
];
const languageChoices = [[], ['Python'], ['COBOL'], ['C++', 'C#'], ['Go', 'Rust', 'Java', 'Kotlin', 'Swift']];
const everySearch = topics.flatMap((topic) => languageChoices.map((languages) => ({ topic, languages, chosen: languages.join(', ') || 'any language' })));

it.each(everySearch)('$topic in $chosen asks for and shows only quality projects', async ({ topic, languages }) => {
  search.mockResolvedValue([...poor.map(([reason, changes]) => project(reason, changes)), project('good')]);
  expect(await names(topic, languages)).toEqual(['good']);

  expect(search.mock.calls.length).toBeGreaterThan(0);
  expect(search.mock.calls.length).toBeLessThanOrEqual(6);
  const pushedAfter = daysAgo(180).slice(0, 10);
  for (const [query] of search.mock.calls) expect(query).toContain(` is:public archived:false stars:>=10 pushed:>${pushedAfter}`);
  for (const language of languages) for (const [query] of search.mock.calls) expect(query).toContain(` language:"${language.toLowerCase()}"`);
  expect(search.mock.calls.some(([query]) => query.includes('good-first-issues:>0'))).toBe(true);
});

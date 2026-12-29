import { expect, it, vi } from 'vitest';
vi.mock('../src/services/repository-service.js', async (original) => ({ ...await original<object>(), findRepos: vi.fn() }));
vi.mock('../src/services/ranking-service.js', () => ({ rankRepos: vi.fn(async (repos) => repos) }));
vi.mock('../src/clients/github-client.js', () => ({ getOpenIssues: vi.fn().mockRejectedValue(new Error('GitHub 503')) }));
import { runMatcher } from '../src/services/matcher-service.js';
import { findRepos } from '../src/services/repository-service.js';

it('still returns repositories when their issues cannot be loaded', async () => {
  vi.mocked(findRepos).mockResolvedValue([{ id: 1, name: 'game', full_name: 'o/game', html_url: '', stargazers_count: 1, owner: { login: 'o' } }]);
  const result = await runMatcher({ tech_stack: [], interests: 'games' }, true);
  expect(result.recommendations).toMatchObject([{ full_name: 'o/game', issues: [] }]);
});

it('lists repositories with open issues first, keeping the ranked order within each group', async () => {
  const repo = (id: number, name: string, open_issues_count: number, has_issues = true) =>
    ({ id, name, full_name: `o/${name}`, html_url: '', stargazers_count: 1, owner: { login: 'o' }, open_issues_count, has_issues });
  vi.mocked(findRepos).mockResolvedValue([
    repo(1, 'none', 0), repo(2, 'one', 1), repo(3, 'disabled', 4, false), repo(4, 'many', 170),
  ]);
  const result = await runMatcher({ tech_stack: [], interests: 'games' }, false);
  expect(result.recommendations.map((item) => item.name)).toEqual(['one', 'many', 'none', 'disabled']);
});

it('lists established projects before unknown ones', async () => {
  const repo = (id: number, stargazers_count: number, open_issues_count: number) =>
    ({ id, name: `${stargazers_count} stars, ${open_issues_count} issues`, full_name: `o/${id}`, html_url: '', stargazers_count, owner: { login: 'o' }, open_issues_count });
  vi.mocked(findRepos).mockResolvedValue([repo(1, 0, 0), repo(2, 0, 5), repo(3, 900, 0), repo(4, 90, 5)]);
  const result = await runMatcher({ tech_stack: [], interests: 'games' }, false);
  expect(result.recommendations.map((item) => item.name)).toEqual(['90 stars, 5 issues', '0 stars, 5 issues', '900 stars, 0 issues', '0 stars, 0 issues']);
});

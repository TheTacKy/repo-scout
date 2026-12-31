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

it('lists established projects first, keeping the ranked order within each group', async () => {
  const repo = (id: number, stargazers_count: number) =>
    ({ id, name: `${stargazers_count} stars`, full_name: `o/${id}`, html_url: '', stargazers_count, owner: { login: 'o' }, open_issues_count: 5 });
  vi.mocked(findRepos).mockResolvedValue([repo(1, 12), repo(2, 90), repo(3, 49), repo(4, 900), repo(5, 50)]);
  const result = await runMatcher({ tech_stack: [], interests: 'games' }, false);
  expect(result.recommendations.map((item) => item.name)).toEqual(['90 stars', '900 stars', '50 stars', '12 stars', '49 stars']);
});

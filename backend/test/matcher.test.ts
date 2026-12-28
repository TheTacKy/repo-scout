import { expect, it, vi } from 'vitest';
vi.mock('../src/services/repository-service.js', () => ({ findRepos: vi.fn() }));
vi.mock('../src/services/ranking-service.js', () => ({ rankRepos: vi.fn(async (repos) => repos) }));
vi.mock('../src/clients/github-client.js', () => ({ getOpenIssues: vi.fn().mockRejectedValue(new Error('GitHub 503')) }));
import { runMatcher } from '../src/services/matcher-service.js';
import { findRepos } from '../src/services/repository-service.js';

it('still returns repositories when their issues cannot be loaded', async () => {
  vi.mocked(findRepos).mockResolvedValue([{ id: 1, name: 'game', full_name: 'o/game', html_url: '', stargazers_count: 1, owner: { login: 'o' } }]);
  const result = await runMatcher({ tech_stack: [], interests: 'games', skill_level: 'beginner', open_source_experience: 'none' }, true);
  expect(result.recommendations).toMatchObject([{ full_name: 'o/game', issues: [] }]);
});

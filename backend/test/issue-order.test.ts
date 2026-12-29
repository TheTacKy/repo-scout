import { expect, it, vi } from 'vitest';
vi.mock('../src/clients/github-client.js', () => ({ getOpenIssues: vi.fn() }));
import { getOpenIssues } from '../src/clients/github-client.js';
import { fetchIssues, serializeIssues } from '../src/services/issue-service.js';

it('puts good first issues first, then help wanted, and marks the good first ones', async () => {
  const issue = (number: number, ...labels: string[]) => ({ number, title: `Issue ${number}`, labels: labels.map((name) => ({ name })) });
  vi.mocked(getOpenIssues).mockResolvedValue([issue(1), issue(2, 'help wanted'), issue(3, 'Good First Issue'), issue(4)]);
  const issues = serializeIssues(await fetchIssues({ owner: { login: 'o' }, name: 'game' }));
  expect(issues.map((item) => [item.number, item.good_first_issue])).toEqual([[3, true], [2, false], [1, false], [4, false]]);
});

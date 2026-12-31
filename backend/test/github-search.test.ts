import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ request: vi.fn(), getJson: vi.fn(), setJson: vi.fn(), config: { githubToken: '' } }));
vi.mock('undici', () => ({ Agent: class {}, request: mocks.request }));
vi.mock('../src/clients/redis-client.js', () => ({ getJson: mocks.getJson, setJson: mocks.setJson }));
vi.mock('../src/config/environment.js', () => ({ config: mocks.config }));
import { countOpenIssues, getOpenIssues, searchRepositories } from '../src/clients/github-client.js';
beforeEach(() => { vi.resetAllMocks(); mocks.config.githubToken = ''; mocks.getJson.mockResolvedValue(null); });
function response(status: number, data: unknown) { return { statusCode: status, headers: {}, body: { json: async () => data } }; }
describe('GitHub repository search', () => {
  it('encodes spaces once and preserves actual plus signs in a search term', async () => {
    mocks.request.mockResolvedValue(response(200, { items: [] }));
    await searchRepositories('C++ is:public archived:false');
    const url = new URL(mocks.request.mock.calls[0]![0]);
    expect(url.searchParams.get('q')).toBe('C++ is:public archived:false');
  });
  it('keeps successful empty searches distinct from failures', async () => {
    mocks.request.mockResolvedValue(response(200, { items: [] }));
    await expect(searchRepositories('rare-topic')).resolves.toEqual([]);
  });
  it.each([[401, 'GITHUB_AUTH_FAILED'], [403, 'GITHUB_SEARCH_UNAVAILABLE'], [429, 'GITHUB_SEARCH_UNAVAILABLE'], [422, 'GITHUB_SEARCH_FAILED'], [500, 'GITHUB_SEARCH_FAILED']])('reports HTTP %s without a retry delay', async (status, code) => {
    mocks.request.mockResolvedValue(response(status as number, {}));
    await expect(searchRepositories('python')).rejects.toMatchObject({ code });
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(mocks.setJson).not.toHaveBeenCalled();
  });
  it('reports network failures rather than empty recommendations', async () => {
    mocks.request.mockRejectedValue(new Error('network down'));
    await expect(searchRepositories('python')).rejects.toMatchObject({ code: 'GITHUB_CONNECTION_FAILED' });
  });
});
describe('open issues', () => {
  it.each([401, 403, 429, 500])('reports HTTP %s instead of pretending there are no issues', async (status) => {
    mocks.request.mockResolvedValue(response(status, {}));
    await expect(getOpenIssues('owner', 'repo')).rejects.toThrow();
    expect(mocks.setJson).not.toHaveBeenCalled();
  });
  it.each([301, 404, 410, 451])('treats HTTP %s as a repository without issues', async (status) => {
    mocks.request.mockResolvedValue(response(status, {}));
    await expect(getOpenIssues('owner', 'repo')).resolves.toEqual([]);
  });
  it('looks further when pull requests fill the first page', async () => {
    const pulls = Array.from({ length: 20 }, (_, i) => ({ number: i, pull_request: {} }));
    mocks.request.mockResolvedValueOnce(response(200, pulls)).mockResolvedValueOnce(response(200, [...pulls, { number: 99 }]));
    await expect(getOpenIssues('owner', 'busy')).resolves.toEqual([{ number: 99 }]);
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });
  it.each([['HTTP 403', () => Promise.resolve(response(403, {}))], ['no connection', () => Promise.reject(new Error('down'))]])('keeps the first issues when looking further fails: %s', async (_, fail) => {
    const pulls = Array.from({ length: 19 }, (_, i) => ({ number: i, pull_request: {} }));
    mocks.request.mockResolvedValueOnce(response(200, [...pulls, { number: 99 }])).mockImplementationOnce(fail);
    await expect(getOpenIssues('owner', 'busy')).resolves.toEqual([{ number: 99 }]);
    mocks.request.mockResolvedValueOnce(response(200, [...pulls, pulls[0]])).mockImplementationOnce(fail);
    await expect(getOpenIssues('owner', 'busy')).rejects.toThrow();
    expect(mocks.setJson).not.toHaveBeenCalled();
  });
  it('asks once when the first page has enough issues or is the only one', async () => {
    mocks.request.mockResolvedValueOnce(response(200, Array.from({ length: 20 }, (_, number) => ({ number }))));
    await getOpenIssues('owner', 'plenty');
    mocks.request.mockResolvedValueOnce(response(200, [{ number: 1, pull_request: {} }]));
    await expect(getOpenIssues('owner', 'quiet')).resolves.toEqual([]);
    expect(mocks.request).toHaveBeenCalledTimes(2);
  });
});
describe('counting open issues without pull requests', () => {
  const repo = (id: number) => ({ id, node_id: `R_${id}`, name: 'r', full_name: 'o/r', html_url: '', stargazers_count: 1, owner: { login: 'o' } });
  it('counts them in one request', async () => {
    mocks.config.githubToken = 'test';
    mocks.request.mockResolvedValue(response(200, { data: { nodes: [{ databaseId: 1, issues: { totalCount: 0 } }, null, { databaseId: 3, issues: { totalCount: 7 } }] } }));
    await expect(countOpenIssues([repo(1), repo(2), repo(3)])).resolves.toEqual(new Map([[1, 0], [3, 7]]));
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mocks.request.mock.calls[0]![1].body).variables.ids).toEqual(['R_1', 'R_2', 'R_3']);
  });
  it('does not ask without a token, which GitHub requires', async () => {
    await expect(countOpenIssues([repo(1)])).resolves.toBeNull();
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it.each([[401, {}], [502, {}], [200, { errors: [{}] }]])('gives no answer, and caches nothing, after HTTP %s %j', async (status, data) => {
    mocks.config.githubToken = 'test';
    mocks.request.mockResolvedValue(response(status, data));
    await expect(countOpenIssues([repo(1)])).resolves.toBeNull();
    expect(mocks.setJson).not.toHaveBeenCalled();
  });
  it('gives no answer when GitHub cannot be reached', async () => {
    mocks.config.githubToken = 'test';
    mocks.request.mockRejectedValue(new Error('network down'));
    await expect(countOpenIssues([repo(1)])).resolves.toBeNull();
  });
});

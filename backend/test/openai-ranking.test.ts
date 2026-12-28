import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ create: vi.fn(), options: vi.fn(), config: { openAiApiKey: 'test-key', openAiModel: 'gpt-6-luna' } }));
vi.mock('openai', () => ({ default: class { constructor(options: unknown) { mocks.options(options); } chat = { completions: { create: mocks.create } }; } }));
vi.mock('../src/config/environment.js', () => ({ config: mocks.config }));
import { rankRepos } from '../src/services/ranking-service.js';
import type { GitHubRepo, Persona } from '../src/types/index.js';

const persona: Persona = { stack: ['Python'], level: 'beginner', interests: 'games', experience: 'none', extracted_keywords: ['games'] };
const repos = ['a', 'b', 'c'].map((name, id): GitHubRepo => ({ id, name, full_name: `o/${name}`, html_url: '', stargazers_count: 1, owner: { login: 'o' } }));
beforeEach(() => { vi.resetAllMocks(); mocks.config.openAiApiKey = 'test-key'; });

describe('rankRepos', () => {
  it('orders repositories with the configured model, without reasoning', async () => {
    mocks.create.mockResolvedValue({ choices: [{ message: { content: '2,0,1' } }] });
    expect((await rankRepos(repos, persona)).map((repo) => repo.name)).toEqual(['c', 'a', 'b']);
    expect(mocks.create.mock.calls[0]![0]).toMatchObject({ model: 'gpt-6-luna', reasoning_effort: 'none' });
    expect(mocks.create.mock.calls[0]![0]).not.toHaveProperty('temperature');
  });
  it('keeps the search order, once and without logging the key, when OpenAI fails', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    mocks.create.mockRejectedValue(new Error('Incorrect API key provided: sk-abc'));
    expect(await rankRepos(repos, persona)).toEqual(repos);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(' ')).not.toContain('sk-abc');
  });
  it('gives up well before the browser does', async () => {
    mocks.create.mockResolvedValue({ choices: [] });
    await rankRepos(repos, persona);
    expect(mocks.options.mock.calls[0]![0]).toMatchObject({ maxRetries: 0 });
    // The signal also covers a response that starts and then stalls; the SDK timeout does not.
    expect(mocks.create.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });
  it('skips OpenAI without a key', async () => {
    mocks.config.openAiApiKey = '';
    expect(await rankRepos(repos, persona)).toEqual(repos);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

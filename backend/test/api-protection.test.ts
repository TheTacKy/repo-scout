import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/services/matcher-service.js', () => ({ runMatcher: vi.fn() }));
vi.mock('../src/clients/github-client.js', () => ({ getOpenIssues: vi.fn() }));
import { buildApp } from '../src/api/app.js';
import { getOpenIssues } from '../src/clients/github-client.js';
import { runMatcher } from '../src/services/matcher-service.js';

const profile = { tech_stack: ['Python'], interests: 'games' };
let app: FastifyInstance;
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(runMatcher).mockResolvedValue({ recommendations: [] } as never);
  vi.mocked(getOpenIssues).mockResolvedValue([]);
  app = buildApp();
});
afterEach(async () => { vi.unstubAllEnvs(); await app.close(); });
const match = (payload: object, options: object = {}) => app.inject({ method: 'POST', url: '/match', payload, ...options });
const issues = (repositories: string[]) => app.inject({ method: 'POST', url: '/issues/batch', payload: { repositories } });

describe('repository names', () => {
  it.each(['../..', 'owner/..', 'owner/.', '../repo', 'owner', 'owner/', '/repo', 'a/b/c', 'owner/re%2fpo', 'owner/repo?x=1', 'owner/repo#x', 'owner/repo\n'])('rejects %j without calling GitHub', async (name) => {
    const response = await issues([name]);
    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe('INVALID_REQUEST');
    expect(getOpenIssues).not.toHaveBeenCalled();
  });
  it.each(['facebook/react', 'vercel/next.js', 'octo_corp/.github', 'a/b'])('accepts %s', async (name) => {
    const response = await issues([name]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ issues: { [name]: [] } });
  });
});

describe('input limits', () => {
  it('rejects more than 20 repositories', async () => {
    expect((await issues(Array.from({ length: 21 }, (_, i) => `owner/r${i}`))).statusCode).toBe(422);
  });
  it.each([
    ['too many languages', { tech_stack: ['a', 'b', 'c', 'd', 'e', 'f'] }],
    ['a very long language', { tech_stack: ['x'.repeat(51)] }],
    ['very long interests', { interests: 'x'.repeat(2001) }],
    ['a missing field', { interests: undefined }],
  ])('rejects %s', async (_name, change) => {
    expect((await match({ ...profile, ...change })).statusCode).toBe(422);
    expect(runMatcher).not.toHaveBeenCalled();
  });
  it('accepts the largest search the form can send', async () => {
    expect((await match({ ...profile, tech_stack: ['a', 'b', 'c', 'd', 'e'], interests: '語'.repeat(2000) })).statusCode).toBe(200);
  });
  it('rejects an oversized body and unreadable JSON with a clear code', async () => {
    const large = await match({ ...profile, extra: 'x'.repeat(40_000) });
    expect([large.statusCode, large.json().code]).toEqual([413, 'REQUEST_TOO_LARGE']);
    const broken = await app.inject({ method: 'POST', url: '/match', payload: '{bad', headers: { 'content-type': 'application/json' } });
    expect([broken.statusCode, broken.json().code]).toEqual([400, 'INVALID_REQUEST']);
  });
});

describe('rate limits', () => {
  it('stops the 11th search in a minute and says when to retry', async () => {
    for (let i = 0; i < 10; i += 1) expect((await match(profile)).statusCode).toBe(200);
    const response = await match(profile);
    expect(response.statusCode).toBe(429);
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    expect(response.json()).toEqual({ code: 'RATE_LIMITED', detail: expect.stringMatching(/try again in \d+ seconds?\./i) });
    expect(runMatcher).toHaveBeenCalledTimes(10);
    expect((await match(profile, { remoteAddress: '203.0.113.9' })).statusCode).toBe(200);
    expect((await issues(['owner/repo'])).statusCode).toBe(200);
    expect((await app.inject('/health')).statusCode).toBe(200);
  });
  it('ignores forged client addresses outside Lambda', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      const ip = `198.51.100.${i}`;
      statuses.push((await match(profile, { headers: { 'x-forwarded-for': ip, 'x-amzn-request-context': JSON.stringify({ http: { sourceIp: ip } }) } })).statusCode);
    }
    expect(statuses.at(-1)).toBe(429);
  });
  it('separates visitors by the address Lambda reports', async () => {
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'repo-scout');
    const from = (ip: string) => match(profile, { headers: { 'x-amzn-request-context': JSON.stringify({ http: { sourceIp: ip } }) } });
    for (let i = 0; i < 10; i += 1) await from('198.51.100.1');
    expect((await from('198.51.100.1')).statusCode).toBe(429);
    expect((await from('198.51.100.2')).statusCode).toBe(200);
    expect((await match(profile, { headers: { 'x-amzn-request-context': 'not json' } })).statusCode).toBe(200);
  });
});

describe('security headers', () => {
  it.each(['/health', '/nope', '/%zz'])('are set on %s', async (url) => {
    const { headers } = await app.inject(url);
    expect(headers['content-security-policy']).toContain("default-src 'none'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).not.toContain('unsafe');
    expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  });
  it('are set on cross-origin preflight answers', async () => {
    const { headers } = await app.inject({ method: 'OPTIONS', url: '/match', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'POST' } });
    expect(headers).toMatchObject({ 'access-control-allow-origin': 'http://localhost:5173', 'x-content-type-options': 'nosniff' });
  });
});

describe('errors', () => {
  it('explains invalid input without showing validation internals', async () => {
    expect((await match({ ...profile, interests: 'x'.repeat(2001) })).json().detail).toBe('Please use up to 5 languages and 2,000 characters of interests.');
    expect((await issues(['../..'])).json().detail).toBe('We couldn’t read that request.');
  });
  it.each([['/nope', 404, 'NOT_FOUND'], ['/%zz', 400, 'INVALID_REQUEST']])('uses the same error shape for %s', async (url, status, code) => {
    const response = await app.inject(url);
    expect([response.statusCode, response.json()]).toEqual([status, { code, detail: expect.any(String) }]);
  });
  it('hides internal details', async () => {
    vi.mocked(runMatcher).mockRejectedValue(new Error('secret path C:/private'));
    const response = await match(profile);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ code: 'INTERNAL_ERROR', detail: 'Something went wrong. Please try again.' });
  });
  it('leaves out repositories whose issues failed, so the page can offer a retry', async () => {
    vi.mocked(getOpenIssues).mockImplementation(async (owner) => { if (owner === 'down') throw new Error('GitHub 503'); return []; });
    expect((await issues(['ok/repo', 'down/repo'])).json()).toEqual({ issues: { 'ok/repo': [] } });
  });
});

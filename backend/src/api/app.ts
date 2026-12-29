import cors from "@fastify/cors";
import rateLimit, { normalizeIP } from "@fastify/rate-limit";
import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { fetchIssues, mapWithConcurrency, serializeIssues } from "../services/issue-service.js";
import { runMatcher } from "../services/matcher-service.js";
import type { UserProfile } from "../types/index.js";
import { GitHubSearchError } from "../clients/github-search-error.js";

interface IssuesRequest { repositories: string[] }

const text = (maxLength: number) => ({ type: "string", maxLength });

const profileSchema = {
  type: "object",
  required: ["tech_stack", "interests"],
  properties: {
    tech_stack: { type: "array", maxItems: 5, items: text(50) },
    interests: text(2_000),
  },
};

// Names become part of a GitHub API path, so "." and ".." must never get through.
const issuesSchema = {
  type: "object",
  required: ["repositories"],
  properties: {
    repositories: {
      type: "array",
      maxItems: 20,
      items: { type: "string", pattern: "^[A-Za-z0-9_-]{1,100}/(?!\\.{1,2}$)[A-Za-z0-9._-]{1,100}$" },
    },
  },
};

// Lambda Web Adapter overwrites this header on every request, so it can be trusted there and nowhere else.
function clientIp(request: FastifyRequest): string {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
    try {
      const ip: unknown = JSON.parse(String(request.headers["x-amzn-request-context"]))?.http?.sourceIp;
      if (typeof ip === "string" && ip) return normalizeIP(ip);
    } catch { /* Fall back to the connection address. */ }
  }
  return normalizeIP(request.ip);
}

// The page loads only its own files, so everything else is refused.
const securityHeaders = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function sendError(error: FastifyError | GitHubSearchError | null, request: FastifyRequest, reply: FastifyReply) {
  reply.headers(securityHeaders); // Malformed URLs fail before any hook runs.
  if (error instanceof GitHubSearchError) {
    return reply.code(error.statusCode).send({ code: error.code, detail: error.message });
  }
  if (error?.validation) {
    const detail = request.routeOptions.url === "/match"
      ? "Please use up to 5 languages and 2,000 characters of interests."
      : "We couldn’t read that request.";
    return reply.code(422).send({ code: "INVALID_REQUEST", detail });
  }
  const status = error?.statusCode ?? 500;
  if (status === 429) {
    const seconds = Number(reply.getHeader("retry-after")) || 60;
    return reply.code(429).send({ code: "RATE_LIMITED", detail: `You’re going a little fast. Please try again in ${seconds} second${seconds === 1 ? "" : "s"}.` });
  }
  if (status === 413) return reply.code(413).send({ code: "REQUEST_TOO_LARGE", detail: "That request is too large." });
  if (status >= 400 && status < 500) return reply.code(status).send({ code: "INVALID_REQUEST", detail: "We couldn’t read that request." });
  console.error("[HTTP] unexpected error", error);
  return reply.code(500).send({ code: "INTERNAL_ERROR", detail: "Something went wrong. Please try again." });
}

export function buildApp(staticRoot = process.env.STATIC_ROOT) {
  const app = Fastify({ logger: false, bodyLimit: 32_768, frameworkErrors: sendError });
  app.setErrorHandler(sendError);
  app.get("/health", async () => ({ status: "ok" }));
  if (staticRoot) {
    app.register(fastifyStatic, { root: staticRoot });
  }
  app.setNotFoundHandler((request, reply) => {
    if (staticRoot && (request.method === "GET" || request.method === "HEAD") && request.url.split("?")[0] === "/search") {
      return reply.sendFile("index.html");
    }
    return reply.code(404).send({ code: "NOT_FOUND", detail: "Not found." });
  });
  // Before cors, which answers preflight requests itself.
  app.addHook("onRequest", async (request, reply) => {
    reply.headers(securityHeaders);
    request.routeOptions.config.startedAt = performance.now();
  });
  app.register(cors, {
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    methods: ["POST"],
    allowedHeaders: ["content-type"],
  });
  app.addHook("onResponse", async (request, reply) => {
    const started = request.routeOptions.config.startedAt as number | undefined;
    const total = started === undefined ? 0 : (performance.now() - started) / 1_000;
    console.log(`[HTTP] method=${request.method} path=${request.url.split("?")[0]} status=${reply.statusCode} total_time=${total.toFixed(4)}s`);
    if (request.method === "POST" && request.url.split("?")[0] === "/match") {
      console.log(`[FINAL TIME] repository_finder total_time=${total.toFixed(4)}s`);
    }
  });

  // Counted per visitor and per running instance; an instance cap must bound the total.
  app.register(rateLimit, { global: false, keyGenerator: clientIp });
  app.register(async (api) => {
    api.post<{ Body: UserProfile; Querystring: { include_issues?: string } }>("/match", {
      schema: { body: profileSchema },
      config: { rateLimit: { max: 10, timeWindow: 60_000 } },
    }, (request) => runMatcher(request.body, request.query.include_issues !== "false"));

    api.post<{ Body: IssuesRequest }>("/issues/batch", {
      schema: { body: issuesSchema },
      config: { rateLimit: { max: 30, timeWindow: 60_000 } },
    }, async (request) => {
      const { repositories } = request.body;
      const entries = await mapWithConcurrency(repositories, 20, async (fullName) => {
        const [owner, name] = fullName.split("/") as [string, string];
        try {
          return [[fullName, serializeIssues(await fetchIssues({ owner: { login: owner }, name }))]] as const;
        } catch {
          // Leaving the repository out tells the page to offer a retry.
          return [];
        }
      });
      return { issues: Object.fromEntries(entries.flat()) };
    });
  });

  return app;
}

declare module "fastify" {
  interface FastifyContextConfig { startedAt?: number }
}

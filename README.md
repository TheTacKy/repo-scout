# Repo Scout

## Project Description

Repo Scout helps developers find open-source GitHub repositories that match their interests, preferred programming languages, and experience level. It searches GitHub for active repositories, ranks the results, and displays relevant open issues.

## How to Run

The frontend uses React and strict TypeScript. Install and start it:

```bash
cd frontend
npm install
npm run dev
```

Check frontend types, lint, and build the production bundle:

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

The build includes type checking. Vite serves `.tsx` files during development.

Use Node.js 24. In another terminal, install and start the TypeScript backend:

```bash
cd backend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and the backend runs at `http://localhost:8000`.

## API Keys Needed

Create a file named `.env` inside the `backend` directory:

```env
GITHUB_TOKEN=your_github_token
OPENAI_API_KEY=your_openai_api_key
REDIS_URL=redis://localhost:6379/0
```

Use a GitHub token with read-only access to public repositories: anyone who can
reach the app can request issues through it. `OPENAI_MODEL` is optional and
defaults to `gpt-6-luna`.

## Limits and errors

Each visitor can make 10 searches and 30 issue requests per minute. A search
accepts up to 5 languages and 2,000 characters of interests. Errors are returned as
`{ "code": "...", "detail": "..." }`; a 429 also sets `Retry-After`.

Limits are counted in memory, separately on each running instance. On AWS, also set
Lambda reserved concurrency and a spending limit in OpenAI.

To run the entire backend test suite:

```bash
npm --prefix backend test
```

## Lambda deployment preparation

The Docker image includes AWS Lambda Web Adapter, which forwards Lambda HTTP
invocations to the existing Fastify server on port 8000. Adapter version 1.1.0
is compiled from AWS's official source, pinned to a commit and archive checksum,
to avoid public ECR anonymous download limits. Rust is used only during the build;
it is not included in the final application image. This adds compilation time.
It waits for `/health`
to return 200 before forwarding requests. React is served by the same server,
so frontend API requests use the same origin. Redis is disabled in the image
unless `REDIS_URL` is explicitly configured.

Build an x86_64 image for Lambda:

```bash
docker build --platform linux/amd64 --provenance=false -t repo-scout:test .
docker run --rm --read-only --tmpfs /tmp -p 8000:8000 repo-scout:test
```

Open `http://localhost:8000`. Real searches require `GITHUB_TOKEN` and
`OPENAI_API_KEY` as runtime environment variables; never bake them into the image.
The read-only filesystem check matches Lambda's restriction: only `/tmp` is writable.

The planned AWS region is `us-west-2` (Oregon), with ECR and Lambda in the same
region and Lambda configured for x86_64. This prepares the image only: AWS
resources and the deployment workflow still need to be configured. CI's Docker
smoke test checks the HTTP server, not the Lambda invocation protocol; a real
Lambda deployment must also be tested.

import OpenAI from "openai";
import { config } from "../config/environment.js";
import type { GitHubRepo, Persona } from "../types/index.js";

export function parseRanking(text: string, repoCount: number): number[] {
  const requested = [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));
  const valid = [...new Set(requested.filter((index) => index >= 0 && index < repoCount))];
  return [...valid, ...Array.from({ length: repoCount }, (_, index) => index).filter((index) => !valid.includes(index))];
}

export async function rankRepos(repos: GitHubRepo[], persona: Persona): Promise<GitHubRepo[]> {
  if (!repos.length || !config.openAiApiKey) return repos;

  const profile = `Tech: ${persona.stack.join(", ")} | Level: ${persona.level || "N/A"} | Interests: ${persona.interests || "Not specified"} | Experience: ${persona.experience || "N/A"}`;
  const repoLines = repos.map((repo, index) => {
    const description = (repo.description ?? "No description").slice(0, 200);
    const topics = repo.topics?.slice(0, 5).join(", ") || "None";
    return `${index}. ${repo.name ?? "Unknown"} | ${repo.language ?? "Unknown"} | ${repo.stargazers_count ?? 0} stars | ${description} | ${topics}`;
  });
  const prompt = `Rank these GitHub repositories for this contributor.\n\nProfile: ${profile}\n\nRepositories:\n${repoLines.join("\n")}\n\nPrioritize interest match, then tech stack match, then skill fit.\nReturn every index exactly once as comma-separated numbers, best first. No other text.`;
  // Ranking is optional: on any failure, answer quickly with the search order instead of waiting.
  const client = new OpenAI({ apiKey: config.openAiApiKey, maxRetries: 0 });
  const started = performance.now();
  try {
    const response = await client.chat.completions.create({
      model: config.openAiModel,
      reasoning_effort: "none",
      messages: [
        { role: "system", content: "Return only comma-separated repository indices." },
        { role: "user", content: prompt },
      ],
    }, { signal: AbortSignal.timeout(12_000) });
    const text = response.choices[0]?.message.content?.trim() ?? "";
    console.log(`[OPENAI_API] repo_ranking time=${((performance.now() - started) / 1_000).toFixed(2)}s`);
    return parseRanking(text, repos.length).map((index) => repos[index]!);
  } catch (error) {
    // The message can contain part of the API key, so log only the kind of error.
    const status = error instanceof Error && "status" in error ? error.status : undefined;
    console.log(`[OPENAI_API] repo_ranking failed: ${error instanceof Error ? error.constructor.name : "unknown"} status=${status ?? "none"}`);
    return repos;
  }
}

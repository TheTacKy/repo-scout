import { describe, expect, it } from "vitest";
import { extractKeywords } from "../src/services/keyword-service.js";

describe("extractKeywords", () => {
  it("preserves distinct interest phrases", () => {
    expect(extractKeywords("I am really interested in Pokemon go, AI, and video games"))
      .toEqual(["pokemon go", "ai", "video games"]);
  });

  it("keeps a short topic intact", () => {
    expect(extractKeywords("game development")).toEqual(["game development"]);
    expect(extractKeywords("minecraft mods")).toEqual(["minecraft mods"]);
  });

  it.each([
    ["Something related to Pokemon Go or game development", ["pokemon go", "game development"]],
    ["Something related to Pokemon", ["pokemon"]],
    ["something related to game development", ["game development"]],
    ["I'd love to build accessible web apps with React", ["accessible web apps", "react"]],
    ["I want to work on machine learning and robotics", ["machine learning", "robotics"]],
    ["Tools for game developers", ["game developers", "tools"]],
    ["Python for climate science", ["climate science", "python"]],
    ["go", ["go"]],
    ["I like Rust and 3D graphics", ["rust", "3d graphics"]],
    ["Charts with D3 and i18n", ["charts", "d3", "i18n"]],
    ["Something", ["open source"]],
  ])("searches for the topics in %j, not the filler", (input, expected) => {
    expect(extractKeywords(input).sort()).toEqual([...expected].sort());
  });

  it("uses a stable fallback for empty input", () => {
    expect(extractKeywords("  ")).toEqual(["open source"]);
  });
});

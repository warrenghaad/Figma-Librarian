import { describe, expect, it } from "vitest";
import { configuredFileKeys, extractFigmaKeys, githubDiscoveryEnabled, watchListKeys } from "./discovery";

describe("extractFigmaKeys", () => {
  it("finds file, design and board keys and ignores community IDs", () => {
    const text = `see https://www.figma.com/file/183VSUg4pC2ZDwk7PK5dLP/FromFigma and
      https://figma.com/design/QVaavJ0ZFn1AOsBnTjr7F1/Tiller?node-id=1-2,
      https://www.figma.com/board/CSXebcFtI1JyEq07xCJ3ko/x, duplicate figma.com/file/183VSUg4pC2ZDwk7PK5dLP
      and https://www.figma.com/community/file/1125744163617429490`;
    expect(extractFigmaKeys(text)).toEqual(["183VSUg4pC2ZDwk7PK5dLP", "QVaavJ0ZFn1AOsBnTjr7F1", "CSXebcFtI1JyEq07xCJ3ko"]);
  });
});

describe("configured files", () => {
  it("RD-06 accepts bare keys and Dev Mode links, without duplicates", () => {
    const value = "PqiUkAHtXuVn4hG45W08Pg, https://www.figma.com/design/PqiUkAHtXuVn4hG45W08Pg/Figma-AI?m=dev&ready-for-dev=1 nOEamjKEXw6oXF9Clp8PGD";
    expect(configuredFileKeys(value).sort()).toEqual(["PqiUkAHtXuVn4hG45W08Pg", "nOEamjKEXw6oXF9Clp8PGD"].sort());
    expect(configuredFileKeys("")).toEqual([]);
  });
  it("RD-07 GitHub discovery is off unless turned on", () => {
    expect(githubDiscoveryEnabled(undefined)).toBe(false);
    expect(githubDiscoveryEnabled("off")).toBe(false);
    expect(githubDiscoveryEnabled("on")).toBe(true);
  });
  it("RD-09 reads the committed watch list, ignoring comments", () => {
    const text = "# my files\nhttps://www.figma.com/design/PqiUkAHtXuVn4hG45W08Pg/Figma-AI?m=dev\n# nOEamjKEXw6oXF9Clp8PGD (commented out)\n";
    expect(watchListKeys(text)).toEqual(["PqiUkAHtXuVn4hG45W08Pg"]);
  });
});

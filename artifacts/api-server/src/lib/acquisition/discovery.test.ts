import { describe, expect, it } from "vitest";
import { extractFigmaKeys } from "./discovery";

describe("extractFigmaKeys", () => {
  it("finds file, design and board keys and ignores community IDs", () => {
    const text = `see https://www.figma.com/file/183VSUg4pC2ZDwk7PK5dLP/FromFigma and
      https://figma.com/design/QVaavJ0ZFn1AOsBnTjr7F1/Tiller?node-id=1-2,
      https://www.figma.com/board/CSXebcFtI1JyEq07xCJ3ko/x, duplicate figma.com/file/183VSUg4pC2ZDwk7PK5dLP
      and https://www.figma.com/community/file/1125744163617429490`;
    expect(extractFigmaKeys(text)).toEqual(["183VSUg4pC2ZDwk7PK5dLP", "QVaavJ0ZFn1AOsBnTjr7F1", "CSXebcFtI1JyEq07xCJ3ko"]);
  });
});

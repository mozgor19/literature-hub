const MAX_TAGS = 6

/** Tags from a model answer with one tag per line; drops bullets, numbering and anything too long. */
export function parseTagList(answer: string): string[] {
  const names = answer.split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").replace(/^["'`#]+|["'`,.;]+$/g, "").trim().toLowerCase())
    .filter((name) => name.length > 1 && name.length <= 50)
  return [...new Set(names)].slice(0, MAX_TAGS)
}

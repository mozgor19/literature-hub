import { describe, expect, it } from "vitest"
import { parseTagList } from "@/lib/tag-list"

describe("parseTagList", () => {
  it("drops bullets, numbers, quotes and duplicates", () => {
    expect(parseTagList("- Deep Learning\n2) \"control\"\n* deep learning\n\n3d vision")).toEqual(["deep learning", "control", "3d vision"])
  })
  it("ignores sentences and keeps at most six", () => {
    expect(parseTagList(`${"uzun ".repeat(20)}\n${["aa", "bb", "cc", "dd", "ee", "ff", "gg"].join("\n")}`)).toHaveLength(6)
  })
})

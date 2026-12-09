import { describe, expect, it } from "vitest";
import { splitSelectedToilet } from "@/lib/splitSelectedToilet";

const T = (id: string) => ({ id });

describe("splitSelectedToilet (#75)", () => {
  it("takes the selected toilet out of the list that gets clustered", () => {
    const r = splitSelectedToilet([T("a"), T("b"), T("c")], "b");
    expect(r.selected).toEqual(T("b"));
    expect(r.clustered).toEqual([T("a"), T("c")]);
  });

  it("clusters everything when nothing is selected or the id is not in the list", () => {
    const list = [T("a"), T("b")];
    expect(splitSelectedToilet(list, null)).toEqual({ clustered: list, selected: null });
    expect(splitSelectedToilet(list, "x")).toEqual({ clustered: list, selected: null });
  });
});

// npm run test   (node:test through tsx)
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { stableOrder } from "./stable-order";

describe("stable order under the pointer", () => {
  test("not frozen: follows the new sorted order", () => {
    assert.deepEqual(stableOrder(["a", "b", "c"], ["c", "a", "d"], false), ["c", "a", "d"]);
  });

  test("frozen: a re-sort moves nothing", () => {
    assert.deepEqual(stableOrder(["a", "b", "c"], ["c", "b", "a"], true), ["a", "b", "c"]);
  });

  test("frozen: an item that left keeps its slot (placeholder), so nothing below moves up", () => {
    const shown = stableOrder(["a", "b", "c"], ["a", "c"], true);
    assert.deepEqual(shown, ["a", "b", "c"]);
  });

  test("frozen: new items go to the end, even if they sort first", () => {
    assert.deepEqual(stableOrder(["b", "c"], ["a", "b", "c"], true), ["b", "c", "a"]);
  });

  test("every item above the pointer keeps its index through any change", () => {
    const before = ["o1", "o2", "o3", "o4"];
    const after = stableOrder(before, ["o0", "o4", "o2", "o5"], true);
    before.forEach((id, index) => assert.equal(after.indexOf(id), index));
  });

  test("unfreezing drops the placeholders", () => {
    const frozen = stableOrder(["a", "b"], ["b"], true);
    assert.deepEqual(stableOrder(frozen, ["b"], false), ["b"]);
  });
});

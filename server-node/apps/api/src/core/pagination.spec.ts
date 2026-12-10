import { describe, expect, it } from "vitest";
import { cursorPageOf, mapCursorPage, paginateAfter } from "./pagination";

const key = (n: number) => n;
const asc = (a: number, b: number) => a - b;

describe("pagination (cursor)", () => {
  it("cursorPageOf: o item a mais indica que há próxima página e não é devolvido", () => {
    expect(cursorPageOf([1, 2, 3], 2, key)).toEqual({ items: [1, 2], nextCursor: 2 });
  });

  it.each([
    [[1, 2], 2],
    [[1], 2],
    [[], 2],
  ])("cursorPageOf(%j, %i): última página → nextCursor null", (fetched, pageSize) => {
    expect(cursorPageOf(fetched, pageSize, key)).toEqual({ items: fetched, nextCursor: null });
  });

  it("paginateAfter: percorre a lista inteira seguindo o nextCursor", () => {
    const all = [1, 2, 3, 4, 5];

    const first = paginateAfter(all, { pageSize: 2 }, key, asc);
    expect(first).toEqual({ items: [1, 2], nextCursor: 2 });

    const second = paginateAfter(all, { after: 2, pageSize: 2 }, key, asc);
    expect(second).toEqual({ items: [3, 4], nextCursor: 4 });

    const last = paginateAfter(all, { after: 4, pageSize: 2 }, key, asc);
    expect(last).toEqual({ items: [5], nextCursor: null });
  });

  it("paginateAfter: um item inserido antes do cursor não repete nada na página seguinte", () => {
    const next = paginateAfter([0, 1, 2, 3], { after: 2, pageSize: 2 }, key, asc);

    expect(next.items).toEqual([3]);
  });

  it("mapCursorPage: converte os itens e mantém o cursor", () => {
    expect(mapCursorPage({ items: [1, 2], nextCursor: 2 }, String)).toEqual({
      items: ["1", "2"],
      nextCursor: 2,
    });
  });
});

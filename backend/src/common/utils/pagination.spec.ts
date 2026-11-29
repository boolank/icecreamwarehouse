import "reflect-metadata";
import { describe, expect, it } from "@jest/globals";
import { PaginationQueryDto } from "../dto/pagination-query.dto";
import { escapeLikeTerm, paginateArray } from "./pagination";

describe("pagination helpers", () => {
  it("keeps legacy unpaginated array responses", () => {
    const records = [{ id: 1 }, { id: 2 }];

    expect(paginateArray(records, new PaginationQueryDto())).toBe(records);
  });

  it("returns requested page items and metadata", () => {
    const result = paginateArray([1, 2, 3, 4, 5], { page: 2, limit: 2 });

    expect(result).toEqual({
      items: [3, 4],
      meta: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });
  });

  it("escapes SQL LIKE wildcard characters in search terms", () => {
    expect(escapeLikeTerm("a%_\\b")).toBe("a\\%\\_\\\\b");
  });
});

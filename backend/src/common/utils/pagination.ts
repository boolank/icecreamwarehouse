import { SelectQueryBuilder } from "typeorm";
import { PaginationQueryDto } from "../dto/pagination-query.dto";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

export function isPaginationRequested(query: PaginationQueryDto): boolean {
  return query.page !== undefined || query.limit !== undefined;
}

export async function paginateQuery<T>(
  queryBuilder: SelectQueryBuilder<T>,
  query: PaginationQueryDto
): Promise<T[] | PaginatedResult<T>> {
  if (!isPaginationRequested(query)) {
    return queryBuilder.getMany();
  }

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const [items, total] = await queryBuilder
    .skip((page - 1) * limit)
    .take(limit)
    .getManyAndCount();

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export function escapeLikeTerm(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function paginateArray<T>(
  items: T[],
  query: PaginationQueryDto
): T[] | PaginatedResult<T> {
  if (!isPaginationRequested(query)) {
    return items;
  }

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const total = items.length;
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

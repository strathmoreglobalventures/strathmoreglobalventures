import { useMemo, useState } from 'react';

export function usePagination<T>(items: T[], pageSize = 5) {
  const [page, setPage] = useState(0);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safeP = Math.min(page, totalPages - 1);

  const pageItems = useMemo(
    () => items.slice(safeP * pageSize, (safeP + 1) * pageSize),
    [items, safeP, pageSize],
  );

  const reset = () => setPage(0);

  return {
    page: safeP,
    setPage,
    totalPages,
    pageItems,
    reset,
    hasNext: safeP < totalPages - 1,
    hasPrev: safeP > 0,
    startIndex: safeP * pageSize,
    endIndex: Math.min((safeP + 1) * pageSize, items.length),
    totalItems: items.length,
  };
}

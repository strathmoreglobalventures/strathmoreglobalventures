import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  onPage: (p: number) => void;
  hasNext: boolean;
  hasPrev: boolean;
}

export default function TablePagination({ page, totalPages, totalItems, startIndex, endIndex, onPage, hasNext, hasPrev }: Props) {
  if (totalItems <= 0) return null;

  const pages: (number | 'ellipsis')[] = [];
  for (let i = 0; i < totalPages; i++) {
    if (i === 0 || i === totalPages - 1 || Math.abs(i - page) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      pages.push('ellipsis');
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-muted-foreground">
      <span>{startIndex + 1}–{endIndex} of {totalItems}</span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!hasPrev} onClick={() => onPage(page - 1)} style={{ touchAction: 'manipulation' }}>
          <ChevronLeft className="h-3.5 w-3.5" />
        </Button>
        {pages.map((p, i) =>
          p === 'ellipsis' ? (
            <span key={`e${i}`} className="px-1">…</span>
          ) : (
            <Button
              key={p}
              variant={p === page ? 'default' : 'ghost'}
              size="icon"
              className="h-7 w-7 text-xs"
              onClick={() => onPage(p)}
              style={{ touchAction: 'manipulation' }}
            >
              {p + 1}
            </Button>
          )
        )}
        <Button variant="ghost" size="icon" className="h-7 w-7" disabled={!hasNext} onClick={() => onPage(page + 1)} style={{ touchAction: 'manipulation' }}>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

import { Children, cloneElement, isValidElement, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type TableHTMLAttributes, type HTMLAttributes } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cx } from './primitives';

export interface TableColumn<T> { key: string; header: ReactNode; render(row: T): ReactNode; sortValue?(row: T): string | number; className?: string }
export interface DataTableProps<T> extends TableHTMLAttributes<HTMLTableElement> { compact?: boolean; data?: readonly T[]; columns?: readonly TableColumn<T>[]; rowKey?(row: T): string; height?: number; emptyText?: ReactNode }
/** Supply data/columns for client sorting + >500-row windowing, or children for server-paginated tables. */
export function DataTable<T>({ compact = false, data, columns, rowKey, height = 400, emptyText, className, children, ...props }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null); const [scroll, setScroll] = useState(0);
  const nativeContainer = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState(0);
  useLayoutEffect(() => {
    const first = nativeContainer.current?.querySelector('tbody > tr:not([aria-hidden])');
    if (!first) return;
    const measure = () => { const height = Math.ceil(first.getBoundingClientRect().height); if (height > 0) setMeasuredHeight(previous => previous === height ? previous : height); };
    measure(); const observer = new ResizeObserver(measure); observer.observe(first); return () => observer.disconnect();
  }, [children, compact, data, columns]);
  const sorted = useMemo(() => { if (!data) return []; const column = columns?.find(item => item.key === sort?.key); const get = column?.sortValue; if (!get || !sort) return data; return [...data].sort((a,b) => { const x = get(a); const y = get(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (sort.direction === 'asc' ? 1 : -1); }); }, [data, columns, sort]);
  if (!data || !columns) {
    const sections = Children.toArray(children);
    const body = sections.find(child => isValidElement(child) && child.type === 'tbody') as ReactElement<HTMLAttributes<HTMLTableSectionElement>> | undefined;
    const rows = body ? Children.toArray(body.props.children) : [];
    if (body && rows.length > 500) {
      const nativeHeight = measuredHeight || (compact ? 40 : 48);
      const start = Math.max(0, Math.min(rows.length - 1, Math.floor(Math.max(0, scroll - nativeHeight) / nativeHeight) - 6));
      const end = Math.min(rows.length, start + Math.ceil(height / nativeHeight) + 13);
      const visible = rows.slice(start, end).map((row, index) => isValidElement<HTMLAttributes<HTMLTableRowElement>>(row) ? cloneElement(row, { 'aria-rowindex': start + index + 2, style: { ...row.props.style, height: nativeHeight } }, Children.map(row.props.children, cell => isValidElement<HTMLAttributes<HTMLTableCellElement>>(cell) ? cloneElement(cell, { style: { ...cell.props.style, paddingTop: 0, paddingBottom: 0, height: nativeHeight } }, <div className="overflow-hidden" style={{ maxHeight: nativeHeight }}>{cell.props.children}</div>) : cell)) : row);
      const first = rows[0]; const colSpan = isValidElement<HTMLAttributes<HTMLTableRowElement>>(first) ? Children.count(first.props.children) : 1;
      const nextBody = cloneElement(body, {}, start > 0 && <tr key="before" aria-hidden="true"><td colSpan={colSpan} style={{ height: start * nativeHeight, padding: 0, border: 0 }} /></tr>, visible, end < rows.length && <tr key="after" aria-hidden="true"><td colSpan={colSpan} style={{ height: (rows.length - end) * nativeHeight, padding: 0, border: 0 }} /></tr>);
      return <div ref={nativeContainer} role="region" aria-label={props['aria-label']} tabIndex={0} className="overflow-auto" style={{ maxHeight: height }} onScroll={event => setScroll(event.currentTarget.scrollTop)}><table {...props} aria-rowcount={rows.length + 1} className={cx('prism-table', compact && 'prism-table-compact', className)}>{sections.map(section => section === body ? nextBody : section)}</table></div>;
    }
    return <table {...props} className={cx('prism-table', compact && 'prism-table-compact', className)}>{children}</table>;
  }
  const rowHeight = compact ? 36 : 44; const virtual = sorted.length > 500; const start = virtual ? Math.max(0, Math.min(sorted.length - 1, Math.floor(Math.max(0, scroll - rowHeight) / rowHeight) - 6)) : 0; const end = virtual ? Math.min(sorted.length, start + Math.ceil(height / rowHeight) + 13) : sorted.length;
  return <div role="region" aria-label={props['aria-label']} tabIndex={0} className="overflow-auto rounded-xl border border-line" style={{ maxHeight: height }} onScroll={event => setScroll(event.currentTarget.scrollTop)}><table {...props} aria-rowcount={sorted.length + 1} className={cx('prism-table', compact && 'prism-table-compact', className)}><thead><tr>{columns.map(column => <th key={column.key} scope="col" className={column.className} aria-sort={column.sortValue ? sort?.key === column.key ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none' : undefined}>{column.sortValue ? <button type="button" className="inline-flex items-center gap-2 text-left" onClick={() => { setSort({ key: column.key, direction: sort?.key === column.key && sort.direction === 'asc' ? 'desc' : 'asc' }); }}>{column.header}{sort?.key !== column.key ? <ArrowUpDown size={12} /> : sort.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />}</button> : column.header}</th>)}</tr></thead><tbody>{virtual && start > 0 && <tr aria-hidden="true"><td colSpan={columns.length} style={{ height: start * rowHeight, padding: 0, border: 0 }} /></tr>}{sorted.slice(start,end).map((row, i) => <tr key={rowKey?.(row) ?? start + i} aria-rowindex={start + i + 2} style={virtual ? { height: rowHeight } : undefined}>{columns.map(column => <td key={column.key} className={column.className}><div className={virtual ? 'truncate' : undefined} style={virtual ? { maxHeight: rowHeight - 16 } : undefined}>{column.render(row)}</div></td>)}</tr>)}{virtual && end < sorted.length && <tr aria-hidden="true"><td colSpan={columns.length} style={{ height: (sorted.length - end) * rowHeight, padding: 0, border: 0 }} /></tr>}{!sorted.length && <tr><td colSpan={columns.length} className="text-center text-secondary">{emptyText ?? '—'}</td></tr>}</tbody></table></div>;
}

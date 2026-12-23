import React from 'react';
import { ArrowDown, Star } from 'lucide-react';
import { daysBefore, RECENT_DAYS } from '../lib/query';
import './DataGrid.css';

const COLUMNS = [
  { label: '목록명', sort: 'name' },
  { label: '제공기관' },
  { label: '분류체계' },
  { label: '포맷' },
  { label: '조회수', sort: 'views', numeric: true },
  { label: '다운로드', sort: 'downloads', numeric: true },
  { label: '등록일', sort: 'created' },
  { label: '수정일', sort: 'updated' },
];

const statusOf = (row, recentFrom, seenDate) => {
  if (seenDate && row.수정일 > seenDate) return { text: '수정됨', className: 'status--unseen' };
  if (!recentFrom) return null;
  if (row.등록일 >= recentFrom) return { text: '신규', className: 'status--new' };
  if (row.수정일 >= recentFrom) return { text: '수정', className: '' };
  return null;
};

const DataGrid = ({ rows, hasMore, sort, onSortChange, baseDate, favorites, emptyText, onRowClick, children }) => {
  const recentFrom = baseDate ? daysBefore(baseDate, RECENT_DAYS) : null;
  return (
    <div className="data-grid-container">
      {children}
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              {COLUMNS.map(c => {
                const active = c.sort === sort;
                return (
                  <th
                    key={c.label}
                    className={c.numeric ? 'col-num' : undefined}
                    aria-sort={c.sort && active ? (c.sort === 'name' ? 'ascending' : 'descending') : undefined}
                  >
                    {c.sort ? (
                      <button type="button" className={`sort-header${active ? ' sort-header--active' : ''}`} onClick={() => onSortChange(c.sort)}>
                        {c.label}
                        {active && <ArrowDown size={14} aria-hidden="true" />}
                      </button>
                    ) : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              const status = statusOf(row, recentFrom, favorites.get(row.목록키));
              return (
                <tr key={row.목록키} onClick={() => onRowClick(row)}>
                  <td className="col-title" data-label="목록명">
                    {/* 클릭은 행이 처리한다. 버튼은 키보드로도 상세를 열 수 있게 한다. */}
                    <button type="button" className="row-title" title={row.목록명}>
                      {favorites.has(row.목록키) && <Star size={14} className="row-star" fill="currentColor" aria-label="즐겨찾기" />}
                      {status && <span className={`status ${status.className}`}>{status.text}</span>}
                      {row.목록명}
                    </button>
                  </td>
                  <td data-label="제공기관">{row.제공기관}</td>
                  <td data-label="분류체계">{row.분류체계}</td>
                  <td data-label="포맷">
                    {row.포맷.length > 0
                      ? <span className="format-badge">{row.포맷[0]}{row.포맷.length > 1 && ` +${row.포맷.length - 1}`}</span>
                      : '-'}
                  </td>
                  <td className="col-num" data-label="조회수">{(row.조회수 ?? 0).toLocaleString()}</td>
                  <td className="col-num" data-label="다운로드">{(row.다운로드수 ?? 0).toLocaleString()}</td>
                  <td className="col-date" data-label="등록일">{row.등록일}</td>
                  <td className="col-date" data-label="수정일">{row.수정일}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="empty-state">{emptyText}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {hasMore && (
        <div className="load-more-indicator">
          <span>스크롤하여 더 보기</span>
        </div>
      )}
    </div>
  );
};

export default React.memo(DataGrid);

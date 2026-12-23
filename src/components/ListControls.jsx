import React from 'react';
import { ArrowUpDown, X } from 'lucide-react';
import './ListControls.css';

const Chip = ({ label, badge, active, onClick }) => (
  <button type="button" className={`chip${active ? ' chip--active' : ''}`} aria-pressed={active} onClick={onClick}>
    {label}
    {badge && <span className="chip-badge">{badge}</span>}
  </button>
);

const ListControls = ({
  view, onViewChange, favoriteCount, favoriteUpdated, keywords, activeKeyword, onKeywordClick,
  totalCount, sortOptions, sort, onSortChange, search, isKeywordSaved, onToggleKeyword,
}) => (
  <div className="list-controls">
    <div className="chips">
      <Chip label="전체" active={view === 'all' && !activeKeyword} onClick={() => onViewChange('all')} />
      <Chip label="신규 등록" active={view === 'new'} onClick={() => onViewChange('new')} />
      <Chip
        label={`즐겨찾기 ${favoriteCount}`}
        badge={favoriteUpdated > 0 ? `수정 ${favoriteUpdated}` : null}
        active={view === 'favorites'}
        onClick={() => onViewChange('favorites')}
      />
      {keywords.map(k => (
        <Chip
          key={k.keyword}
          label={`“${k.keyword}”`}
          badge={k.newCount > 0 ? `새 ${k.newCount.toLocaleString()}` : null}
          active={activeKeyword === k.keyword}
          onClick={() => onKeywordClick(k)}
        />
      ))}
    </div>
    <div className="list-summary">
      <span className="total-count" role="status">
        {search && <>‘{search}’ 검색 결과 </>}총 <strong>{totalCount.toLocaleString()}</strong>건
      </span>
      {search && (
        <button type="button" className="text-btn" onClick={onToggleKeyword}>
          {isKeywordSaved ? '관심 키워드 해제' : '관심 키워드로 저장'}
        </button>
      )}
      <label className="sort-select">
        <ArrowUpDown size={16} aria-hidden="true" />
        <span className="visually-hidden">정렬</span>
        <select value={sort} onChange={e => onSortChange(e.target.value)}>
          {sortOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
    </div>
  </div>
);

export const NoticeBar = ({ text, actionLabel, onAction, onClose }) => (
  <div className="notice-bar" role="status">
    <span>{text}</span>
    {actionLabel && <button type="button" className="text-btn" onClick={onAction}>{actionLabel}</button>}
    <button type="button" className="notice-close" onClick={onClose} aria-label="알림 닫기"><X size={18} /></button>
  </div>
);

export default React.memo(ListControls);

import React, { useEffect } from 'react';
import { X, ExternalLink, Star } from 'lucide-react';
import './DetailPanel.css';

const DetailRow = ({ label, value }) => (value ? (
  <div className="info-row">
    <dt className="info-label">{label}</dt>
    <dd>{value}</dd>
  </div>
) : null);

const DetailPanel = ({ data, isFavorite, onToggleFavorite, onClose }) => {
  useEffect(() => {
    const onKeyDown = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="panel-overlay" onClick={onClose} />
      <div className="detail-panel" role="dialog" aria-modal="true" aria-label="데이터 상세 정보">
        <div className="panel-header">
          <h2>데이터 상세 정보</h2>
          <button type="button" className="favorite-btn" aria-pressed={isFavorite} onClick={onToggleFavorite}>
            <Star size={18} fill={isFavorite ? 'currentColor' : 'none'} />
            {isFavorite ? '즐겨찾기 해제' : '즐겨찾기'}
          </button>
          <button className="close-btn" onClick={onClose} aria-label="닫기" autoFocus>
            <X size={24} />
          </button>
        </div>
        <div className="panel-content">
          <h3 className="data-title">{data.목록명}</h3>

          <dl className="info-list">
            <DetailRow label="제공기관" value={data.제공기관} />
            <DetailRow label="분류체계" value={data.분류체계} />
            <DetailRow label="목록유형" value={data.목록유형} />
            <DetailRow label="등록일" value={data.등록일} />
            <DetailRow label="업데이트 주기" value={data.업데이트주기} />
            <DetailRow label="다음 등록 예정" value={data.차기등록예정일} />
            <DetailRow label="이용허락범위" value={data.이용허락범위} />
            <DetailRow label="API 유형" value={data.api유형} />
            <DetailRow label="신청 트래픽" value={data.신청트래픽} />
            <DetailRow label="심의 유형" value={data.심의유형} />
          </dl>

          <div className="info-group">
            <span className="info-label">확장자 (데이터포맷)</span>
            <span className="info-value">
              {data.포맷?.map(f => (
                <span key={f} className="format-badge">{f}</span>
              ))}
            </span>
          </div>

          <div className="info-group">
            <span className="info-label">설명</span>
            <p className="info-desc">{data.설명 || '설명 없음'}</p>
          </div>

          <div className="info-grid">
            <div className="info-item">
              <span className="info-label">수정일</span>
              <span className="info-value">{data.수정일}</span>
            </div>
            <div className="info-item">
              <span className="info-label">조회수</span>
              <span className="info-value">{(data.조회수 ?? 0).toLocaleString()}</span>
            </div>
            <div className="info-item">
              <span className="info-label">다운로드 수</span>
              <span className="info-value">{(data.다운로드수 ?? 0).toLocaleString()}</span>
            </div>
            <div className="info-item">
              <span className="info-label">비용유무</span>
              <span className="info-value">{data.비용유무 ?? '-'}</span>
            </div>
          </div>

          {data.목록_url && (
            <a
              href={data.목록_url}
              target="_blank"
              rel="noopener noreferrer"
              className="external-link-btn"
            >
              <ExternalLink size={18} />
              공공데이터포털에서 보기
            </a>
          )}
        </div>
      </div>
    </>
  );
};

export default DetailPanel;

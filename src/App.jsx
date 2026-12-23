import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  getSyncState, syncFromSupabase, checkForUpdate, loadAllDatasets,
  loadFavorites, saveFavorite, removeFavorite,
  loadKeywords, saveKeyword, removeKeyword,
  ITEMS_PER_PAGE,
} from './lib/db';
import {
  computeFilterOptions, countNewMatches, createDataset, queryRows,
  EMPTY_FILTERS, RELEVANCE_SORT, SORTS,
} from './lib/query';
import TopBar from './components/TopBar';
import Sidebar from './components/Sidebar';
import DataGrid from './components/DataGrid';
import DetailPanel from './components/DetailPanel';
import ListControls, { NoticeBar } from './components/ListControls';
import './App.css';

const EMPTY_DATASET = createDataset([]);
const EMPTY_OPTIONS = computeFilterOptions([]);
const SEARCH_SORTS = [RELEVANCE_SORT, ...SORTS];

const describeSync = ({ added, changed, removed }) =>
  `신규 ${added.toLocaleString()}건, 수정 ${changed.toLocaleString()}건, 삭제 ${removed.toLocaleString()}건을 반영했습니다.`;

function App() {
  const [appState, setAppState] = useState('init');
  const [syncProgress, setSyncProgress] = useState({ current: 0, total: 0 });
  const [initError, setInitError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [syncState, setSyncState] = useState({ version: 0, baseDate: null });
  const [dataset, setDataset] = useState(EMPTY_DATASET);
  const [filterOptions, setFilterOptions] = useState(EMPTY_OPTIONS);
  const [favorites, setFavorites] = useState(new Map());
  const [keywords, setKeywords] = useState([]);

  // Separate input value from submitted search
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState({ search: '', filters: EMPTY_FILTERS, sort: 'views', view: 'all' });
  const [displayLimit, setDisplayLimit] = useState(ITEMS_PER_PAGE);
  const [selectedRow, setSelectedRow] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const contentAreaRef = useRef(null);
  const startedRef = useRef(false);
  const { baseDate, version } = syncState;
  const hasLocalData = version > 0;

  // 즐겨찾기 보기가 아닐 때는 즐겨찾기 변경으로 전체를 다시 거르지 않는다.
  const viewFavorites = query.view === 'favorites' ? favorites : null;
  const filteredRows = useMemo(
    () => queryRows(dataset, { ...query, baseDate, favorites: viewFavorites }),
    [dataset, query, baseDate, viewFavorites]
  );
  const displayedRows = useMemo(() => filteredRows.slice(0, displayLimit), [filteredRows, displayLimit]);
  const hasMore = displayLimit < filteredRows.length;

  const favoriteUpdated = useMemo(
    () => dataset.rows.filter(r => favorites.has(r.목록키) && r.수정일 > favorites.get(r.목록키)).length,
    [dataset, favorites]
  );

  // 조건이 바뀌면 처음부터 다시 보여준다
  const updateQuery = (update) => {
    setQuery(prev => ({ ...prev, ...update(prev) }));
    setDisplayLimit(ITEMS_PER_PAGE);
    if (contentAreaRef.current) contentAreaRef.current.scrollTop = 0;
  };

  // Infinite scroll via scroll event
  useEffect(() => {
    const el = contentAreaRef.current;
    if (!el || !hasMore) return;
    const onScroll = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 300) setDisplayLimit(prev => prev + ITEMS_PER_PAGE);
    };
    // 화면이 커서 첫 페이지로 스크롤이 생기지 않으면 바로 더 채운다
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [hasMore, displayLimit, appState]);

  const loadLocal = async () => {
    const [state, rows, favs, words] = await Promise.all([
      getSyncState(), loadAllDatasets(), loadFavorites(), loadKeywords(),
    ]);
    setSyncState(state);
    setDataset(createDataset(rows));
    setFilterOptions(computeFilterOptions(rows));
    setFavorites(favs);
    setKeywords(words.map(k => ({ keyword: k.검색어, newCount: countNewMatches(rows, k.검색어, k.확인차수) })));
    setAppState('ready');
  };

  const fail = (e) => {
    setInitError(e?.message || '데이터 동기화 중 오류가 발생했습니다.');
    setAppState('error');
  };

  const runSync = async () => {
    setNotice(null);
    setAppState('syncing');
    setSyncProgress({ current: 0, total: 0 });
    try {
      const result = await syncFromSupabase((current, total) => setSyncProgress({ current, total }));
      await loadLocal();
      if (result.upToDate) setNotice({ text: '이미 최신 데이터입니다.' });
      else if (!result.full) setNotice({ text: describeSync(result) });
    } catch (e) {
      fail(e);
    }
  };

  useEffect(() => {
    // 개발 모드(StrictMode)에서 두 번 실행되지 않게 한다
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        if (!(await getSyncState()).version) {
          await runSync();
          return;
        }
        await loadLocal();
      } catch (e) {
        fail(e);
        return;
      }
      // 오프라인이면 조용히 넘어가고 저장된 데이터를 계속 보여준다.
      const newer = await checkForUpdate().catch(() => null);
      if (newer) setNotice({ text: `${newer} 기준 새 데이터가 있습니다.`, canSync: true });
    })();
    // 처음 한 번만 실행한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitSearch = (text) => {
    const search = text.trim();
    if (search === query.search) return;
    updateQuery(prev => {
      // 검색을 시작하면 관련도순, 끝내면 조회수순으로 돌린다. 직접 고른 정렬은 그대로 둔다.
      let { sort } = prev;
      if (search && !prev.search && sort === 'views') sort = RELEVANCE_SORT.id;
      if (!search && sort === RELEVANCE_SORT.id) sort = 'views';
      return { search, sort };
    });
  };

  const handleSearchChange = (value) => {
    setSearchInput(value);
    if (!value) submitSearch(''); // Clear immediately when emptied
  };

  const setFilters = update => updateQuery(prev => ({ filters: { ...prev.filters, ...update(prev.filters) } }));

  const handleFilterChange = (category, value) => {
    setFilters(prev => {
      const cur = prev[category];
      return { [category]: cur.includes(value) ? cur.filter(v => v !== value) : [...cur, value] };
    });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    submitSearch('');
    setFilters(() => EMPTY_FILTERS);
  };

  const isKeywordSaved = keywords.some(k => k.keyword === query.search);
  const activeKeyword = query.view === 'all' && isKeywordSaved ? query.search : null;

  const handleViewChange = (view) => {
    // '전체'는 관심 키워드 검색에서도 빠져나온다
    if (view === 'all' && activeKeyword) {
      setSearchInput('');
      submitSearch('');
    }
    updateQuery(() => (view === 'new' ? { view, sort: 'created' } : { view }));
  };

  const handleKeywordClick = ({ keyword, newCount }) => {
    setSearchInput(keyword);
    // 새 항목이 있으면 바로 위에 보이도록 등록순으로 연다
    updateQuery(() => ({ search: keyword, view: 'all', sort: newCount > 0 ? 'created' : RELEVANCE_SORT.id }));
    if (newCount > 0) {
      saveKeyword(keyword, version);
      setKeywords(prev => prev.map(k => (k.keyword === keyword ? { ...k, newCount: 0 } : k)));
    }
  };

  const handleToggleKeyword = () => {
    const keyword = query.search;
    if (isKeywordSaved) {
      removeKeyword(keyword);
      setKeywords(prev => prev.filter(k => k.keyword !== keyword));
    } else {
      saveKeyword(keyword, version);
      setKeywords(prev => [...prev, { keyword, newCount: 0 }]);
    }
  };

  const markFavorite = (row) => {
    saveFavorite(row);
    setFavorites(prev => new Map(prev).set(row.목록키, row.수정일));
  };

  const handleToggleFavorite = (row) => {
    if (!favorites.has(row.목록키)) {
      markFavorite(row);
      return;
    }
    removeFavorite(row.목록키);
    setFavorites(prev => {
      const next = new Map(prev);
      next.delete(row.목록키);
      return next;
    });
  };

  const handleRowClick = (row) => {
    setSelectedRow(row);
    // 수정된 즐겨찾기는 상세를 열면 확인한 것으로 본다
    if (row.수정일 > favorites.get(row.목록키)) markFavorite(row);
  };

  if (appState === 'init' || appState === 'syncing') {
    const { current, total } = syncProgress;
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    return (
      <div className="sync-screen">
        <div className="sync-box">
          <div className="sync-spinner" />
          <h2 className="sync-title">
            {appState === 'init' ? '초기화 중...' : '데이터 동기화 중...'}
          </h2>
          {total > 0 && (
            <>
              <p className="sync-count">{current.toLocaleString()} / {total.toLocaleString()}건</p>
              <div className="sync-progress-bar">
                <div className="sync-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <p className="sync-pct">{pct}%</p>
            </>
          )}
          <p className="sync-note">{hasLocalData ? '달라진 데이터만 받습니다.' : '처음 한 번만 전체를 받습니다. 중간에 끊겨도 이어서 받습니다.'}</p>
        </div>
      </div>
    );
  }

  if (appState === 'error') {
    return (
      <div className="sync-screen">
        <div className="sync-box">
          <h2 className="sync-title">{hasLocalData ? '동기화 실패' : '초기화 실패'}</h2>
          <p className="sync-note">{initError}</p>
          <button className="sync-retry-btn" onClick={runSync}>다시 시도</button>
          {hasLocalData && (
            <button className="sync-retry-btn" onClick={() => setAppState('ready')}>기존 데이터로 계속 보기</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <TopBar
        searchInput={searchInput}
        onSearchChange={handleSearchChange}
        onSearchSubmit={() => submitSearch(searchInput)}
        onMenuClick={() => setSidebarOpen(true)}
        onRefresh={runSync}
        baseDate={baseDate}
      />

      <div className="main-content">
        {sidebarOpen && (
          <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
        )}
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          filters={filterOptions}
          baseDate={baseDate}
          selectedFilters={query.filters}
          onFilterChange={handleFilterChange}
          onCategoryChange={categories => setFilters(() => ({ categories }))}
          onPeriodChange={period => setFilters(() => ({ period }))}
          onClearFilters={handleClearFilters}
        />

        <div className="content-area" ref={contentAreaRef}>
          {notice && (
            <NoticeBar
              text={notice.text}
              actionLabel={notice.canSync ? '받기' : null}
              onAction={runSync}
              onClose={() => setNotice(null)}
            />
          )}
          <DataGrid
            rows={displayedRows}
            hasMore={hasMore}
            sort={query.sort}
            onSortChange={sort => updateQuery(() => ({ sort }))}
            baseDate={baseDate}
            favorites={favorites}
            emptyText={query.view === 'favorites' && !favorites.size
              ? '즐겨찾기한 데이터가 없습니다. 상세 화면의 별표를 눌러 추가하세요.'
              : '조건에 맞는 데이터가 없습니다. 검색어나 필터를 줄여보세요.'}
            onRowClick={handleRowClick}
          >
            <ListControls
              view={query.view}
              onViewChange={handleViewChange}
              favoriteCount={favorites.size}
              favoriteUpdated={favoriteUpdated}
              keywords={keywords}
              activeKeyword={activeKeyword}
              onKeywordClick={handleKeywordClick}
              totalCount={filteredRows.length}
              sortOptions={query.search ? SEARCH_SORTS : SORTS}
              sort={query.sort}
              onSortChange={sort => updateQuery(() => ({ sort }))}
              search={query.search}
              isKeywordSaved={isKeywordSaved}
              onToggleKeyword={handleToggleKeyword}
            />
          </DataGrid>
        </div>
      </div>

      {selectedRow && (
        <DetailPanel
          data={selectedRow}
          isFavorite={favorites.has(selectedRow.목록키)}
          onToggleFavorite={() => handleToggleFavorite(selectedRow)}
          onClose={() => setSelectedRow(null)}
        />
      )}
    </div>
  );
}

export default App;

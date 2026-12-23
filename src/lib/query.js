// 목록 검색·필터·정렬. 앱(public-data-explorer-android)의 src/lib/query.js 와 같은 규칙을 쓴다.

export const EMPTY_FILTERS = { types: [], agencies: [], categories: [], formats: [], period: null };

const desc = (a, b) => (a === b ? 0 : (a ?? '') < (b ?? '') ? 1 : -1);
const byKey = (a, b) => b.목록키 - a.목록키;

export const SORTS = [
  { id: 'views', label: '조회수 많은 순', compare: (a, b) => (b.조회수 ?? 0) - (a.조회수 ?? 0) || byKey(a, b) },
  { id: 'created', label: '최근 등록순', compare: (a, b) => desc(a.등록일, b.등록일) || byKey(a, b) },
  { id: 'updated', label: '최근 수정순', compare: (a, b) => desc(a.수정일, b.수정일) || byKey(a, b) },
  { id: 'downloads', label: '다운로드·활용신청 많은 순', compare: (a, b) => (b.다운로드수 ?? 0) - (a.다운로드수 ?? 0) || byKey(a, b) },
  { id: 'name', label: '이름순', compare: (a, b) => desc(b.목록명, a.목록명) || -byKey(a, b) },
];
export const RELEVANCE_SORT = { id: 'relevance', label: '관련도순' };

export const PERIODS = [
  { id: '1w', label: '1주', days: 7 },
  { id: '1m', label: '1개월', days: 30 },
  { id: '6m', label: '6개월', days: 182 },
  { id: '1y', label: '1년', days: 365 },
];

// 이 기간 안에 등록·수정된 항목에 '신규'·'수정' 표시를 붙인다.
export const RECENT_DAYS = 30;

export function daysBefore(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

const FORMAT_ALIASES = { JPEG: 'JPG', TEXT: 'TXT', TIF: 'TIFF', HTM: 'HTML' };

// 'csv'/'CSV' 를 합치고 'JSON+XML' 을 두 포맷으로 나눈다.
export function normalizeFormats(formats) {
  const out = new Set();
  for (const raw of formats ?? []) {
    for (const part of String(raw).split(/[+,]/)) {
      const f = part.trim().toUpperCase();
      if (f && f !== '-') out.add(FORMAT_ALIASES[f] ?? f);
    }
  }
  return [...out];
}

export function searchTerms(search) {
  return [...new Set((search ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean))];
}

const has = (text, term) => !!text && text.toLowerCase().includes(term);

// 제목 > 키워드 > 기관 > 설명 순으로 일치한 단어에 가중치를 준다. 0 이면 어디에도 없다.
function scoreTerm(row, term) {
  const score = (has(row.목록명, term) ? 8 : 0) + (has(row.키워드, term) ? 4 : 0) + (has(row.제공기관, term) ? 2 : 0);
  return score || (has(row.설명, term) ? 1 : 0);
}

/** 정렬 결과를 재사용할 수 있도록 전체 행을 감싼다. */
export function createDataset(rows) {
  const sorted = new Map();
  return {
    rows,
    sortedBy(id) {
      const sort = SORTS.find(s => s.id === id) ?? SORTS[0];
      if (!sorted.has(sort.id)) sorted.set(sort.id, [...rows].sort(sort.compare));
      return sorted.get(sort.id);
    },
  };
}

/**
 * @param view 'all' | 'new' | 'favorites'
 * @param favorites 목록키를 키로 갖는 Map
 * @param baseDate 데이터 기준일. 기간 조건은 오늘이 아니라 기준일에서 거꾸로 센다.
 */
export function queryRows(dataset, { search, filters = EMPTY_FILTERS, sort = 'views', view = 'all', baseDate, favorites }) {
  let result = dataset.sortedBy(sort);
  const keep = test => { result = result.filter(test); };

  if (view === 'favorites') keep(r => favorites.has(r.목록키));
  if (view === 'new' && baseDate) {
    const from = daysBefore(baseDate, RECENT_DAYS);
    keep(r => r.등록일 >= from);
  }
  const period = PERIODS.find(p => p.id === filters.period);
  if (period && baseDate) {
    const from = daysBefore(baseDate, period.days);
    keep(r => r.수정일 >= from);
  }
  for (const [key, column] of [['types', '목록유형'], ['agencies', '제공기관'], ['categories', '분류체계']]) {
    if (filters[key].length) {
      const allowed = new Set(filters[key]);
      keep(r => allowed.has(r[column]));
    }
  }
  if (filters.formats.length) keep(r => r.포맷.some(f => filters.formats.includes(f)));

  const terms = searchTerms(search);
  if (!terms.length) return result;

  const scored = [];
  for (const row of result) {
    let total = 0;
    for (const term of terms) {
      const s = scoreTerm(row, term);
      if (!s) { total = 0; break; }
      total += s;
    }
    if (total) scored.push({ row, total });
  }
  // sort 는 안정적이므로 점수가 같으면 조회수 순서가 유지된다.
  if (sort === RELEVANCE_SORT.id) scored.sort((a, b) => b.total - a.total);
  return scored.map(s => s.row);
}

/** 관심 키워드를 마지막으로 확인한 뒤 등록된 항목 수 */
export function countNewMatches(rows, keyword, sinceVersion) {
  const terms = searchTerms(keyword);
  return rows.filter(r => r.등록차수 > sinceVersion && terms.every(t => scoreTerm(r, t))).length;
}

export function computeFilterOptions(rows) {
  const types = new Set(), agencies = new Set(), categories = new Set();
  const formats = new Map();
  for (const r of rows) {
    if (r.목록유형) types.add(r.목록유형);
    if (r.제공기관) agencies.add(r.제공기관);
    if (r.분류체계) categories.add(r.분류체계);
    for (const f of r.포맷) formats.set(f, (formats.get(f) ?? 0) + 1);
  }
  return {
    types: [...types].sort(),
    agencies: [...agencies].sort(),
    categories: [...categories].sort(),
    formats: [...formats].sort((a, b) => b[1] - a[1]).map(([f]) => f),
  };
}

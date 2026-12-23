import test from 'node:test';
import assert from 'node:assert/strict';
import { countNewMatches, createDataset, normalizeFormats, queryRows, EMPTY_FILTERS } from '../src/lib/query.js';
import { syncDatasets } from '../src/lib/sync.js';

const row = (목록키, extra = {}) => ({
  목록키, 목록명: `자료 ${목록키}`, 제공기관: '기관', 분류체계: '교통 - 도로', 목록유형: '파일데이터', 키워드: '', 설명: '',
  포맷: ['CSV'], 조회수: 0, 다운로드수: 0, 등록일: '2020-01-01', 수정일: '2020-01-01', 등록차수: 1, 변경차수: 1, ...extra,
});
const rows = [
  row(1, { 목록명: '서울 주차장', 조회수: 5, 등록일: '2026-11-20', 수정일: '2026-11-20' }),
  row(2, { 목록명: '부산 버스', 설명: '서울 주차 안내', 조회수: 50, 수정일: '2026-11-25', 포맷: ['JSON', 'XML'] }),
  row(3, { 목록명: '대기 오염', 조회수: 9, 다운로드수: 7, 등록차수: 2 }),
];
const keys = opts => queryRows(createDataset(rows), { baseDate: '2026-11-30', favorites: new Map([[3, '']]), ...opts }).map(r => r.목록키);

test('정렬', () => {
  assert.deepEqual(keys({ sort: 'views' }), [2, 3, 1]);
  assert.deepEqual(keys({ sort: 'created' }), [1, 3, 2]);
  assert.deepEqual(keys({ sort: 'updated' }), [2, 1, 3]);
  assert.deepEqual(keys({ sort: 'downloads' }), [3, 2, 1]);
  assert.deepEqual(keys({ sort: 'name' }), [3, 2, 1]);
});

test('여러 단어는 순서와 상관없이 모두 포함해야 한다', () => {
  assert.deepEqual(keys({ search: '주차 서울', sort: 'relevance' }), [1, 2]);
  assert.deepEqual(keys({ search: '주차 서울', sort: 'views' }), [2, 1]);
  assert.deepEqual(keys({ search: '서울 오염' }), []);
});

test('필터와 보기', () => {
  assert.deepEqual(keys({ filters: { ...EMPTY_FILTERS, formats: ['JSON'] } }), [2]);
  assert.deepEqual(keys({ filters: { ...EMPTY_FILTERS, period: '1w' } }), [2]);
  assert.deepEqual(keys({ view: 'new' }), [1]);
  assert.deepEqual(keys({ view: 'favorites' }), [3]);
  assert.equal(countNewMatches(rows, '오염', 1), 1);
  assert.equal(countNewMatches(rows, '오염', 2), 0);
});

test('포맷 정리', () => {
  assert.deepEqual(normalizeFormats(['csv', 'CSV', 'JSON+XML', '-']), ['CSV', 'JSON', 'XML']);
});

function fakeStore() {
  const items = new Map();
  const s = {
    items, counts: null, state: { version: 0, baseDate: null, pendingVersion: 0, cursor: 0 },
    getState: async () => s.state,
    setState: async p => { s.state = { ...s.state, ...p }; },
    clear: async () => items.clear(),
    count: async () => items.size,
    countAddedSince: async v => [...items.values()].filter(r => r.등록차수 > v).length,
    putPage: async (page, cursor) => { page.forEach(r => items.set(r.목록키, r)); await s.setState({ cursor }); },
    deleteKeys: async ks => ks.filter(k => items.delete(k)).length,
    setCounts: async c => { s.counts = c; },
  };
  return s;
}
function fakeRemote(server) {
  const changed = (since, after) => server.rows.filter(r => r.변경차수 > since && r.목록키 > after).sort((a, b) => a.목록키 - b.목록키);
  return {
    asked: [],
    fetchState: async () => ({ version: server.version, baseDate: '2026-11-30', total: server.rows.length }),
    countChanged: async since => changed(since, 0).length,
    async fetchChanged(since, after) {
      this.asked.push([since, after]);
      if (server.failAfter !== undefined && after >= server.failAfter) throw new Error('끊김');
      return changed(since, after).slice(0, 2);
    },
    fetchDeleted: async (_since, after) => (server.deleted ?? []).filter(k => k > after),
    fetchCounts: async after => {
      const k = server.rows.map(r => r.목록키).filter(x => x > after);
      return { k, v: k.map(() => 100), d: k.map(() => 10) };
    },
  };
}

test('전체 받기 → 끊김 → 이어받기 → 변경분 받기', async () => {
  const store = fakeStore();
  const server = { version: 1, rows: [1, 2, 3, 4, 5].map(k => row(k)), failAfter: 4 };
  await assert.rejects(syncDatasets(store, fakeRemote(server)), /끊김/);
  assert.equal(store.items.size, 4);
  assert.equal(store.state.version, 0);

  delete server.failAfter;
  const remote = fakeRemote(server);
  assert.deepEqual(await syncDatasets(store, remote), { full: true, total: 5 });
  assert.deepEqual(remote.asked[0], [0, 4]);
  assert.deepEqual(await syncDatasets(store, remote), { upToDate: true });

  server.version = 2;
  server.rows = [...server.rows.filter(r => r.목록키 !== 5), row(6, { 등록차수: 2, 변경차수: 2 })];
  server.rows[0] = row(1, { 목록명: '바뀜', 변경차수: 2 });
  server.deleted = [5];
  assert.deepEqual(await syncDatasets(store, fakeRemote(server)), { added: 1, changed: 1, removed: 1 });
  assert.equal(store.items.get(1).목록명, '바뀜');
  assert.deepEqual([...store.items.keys()].sort(), [1, 2, 3, 4, 6]);
  assert.equal(store.counts.k.length, 5);
});

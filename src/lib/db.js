import Dexie from 'dexie';
import * as remote from './remote.js';
import { syncDatasets } from './sync.js';

export const ITEMS_PER_PAGE = 20;

const db = new Dexie('PublicDataExplorer');
db.version(1).stores({
  datasets: 'id, 목록유형, 제공기관, 분류체계',
  meta: 'key',
});
// id 는 서버 재적재 때 바뀌므로 포털의 목록키를 기본 키로 쓰는 새 저장소로 옮긴다.
// 기본 키는 바꿀 수 없어 이전 저장소를 지우고 전체를 한 번 다시 받는다.
db.version(2).stores({
  datasets: null,
  items: '목록키, 등록차수',
  favorites: '목록키',
  keywords: '++id, &검색어',
  meta: 'key',
});

const EMPTY_STATE = { version: 0, baseDate: null, pendingVersion: 0, cursor: 0 };

const store = {
  async getState() {
    return { ...EMPTY_STATE, ...(await db.meta.get('sync'))?.value };
  },
  async setState(patch) {
    await db.transaction('rw', db.meta, async () => {
      await db.meta.put({ key: 'sync', value: { ...(await store.getState()), ...patch } });
    });
  },
  async clear() {
    await db.items.clear();
    await db.meta.delete('counts');
  },
  count: () => db.items.count(),
  countAddedSince: version => db.items.where('등록차수').above(version).count(),
  async putPage(rows, cursor) {
    await db.transaction('rw', db.items, db.meta, async () => {
      await db.items.bulkPut(rows);
      await store.setState({ cursor });
    });
  },
  deleteKeys: keys => db.items.where('목록키').anyOf(keys).delete(),
  setCounts: value => db.meta.put({ key: 'counts', value }),
};

export const getSyncState = store.getState;

export function syncFromSupabase(onProgress) {
  const run = () => syncDatasets(store, remote, onProgress);
  // 여러 탭이 동시에 받지 않게 한다. 나중 탭은 기다렸다가 이미 최신임을 확인하고 끝난다.
  return navigator.locks ? navigator.locks.request('dataset-sync', run) : run();
}

/** 서버에 더 새로운 데이터가 있으면 그 기준일을 돌려준다. */
export async function checkForUpdate() {
  const [server, local] = await Promise.all([remote.fetchState(), store.getState()]);
  return server.version !== local.version ? server.baseDate : null;
}

export async function loadAllDatasets() {
  const [rows, counts] = await Promise.all([db.items.toArray(), db.meta.get('counts')]);
  if (counts) {
    const { k, v, d } = counts.value;
    const index = new Map(k.map((key, i) => [key, i]));
    for (const row of rows) {
      const i = index.get(row.목록키);
      if (i !== undefined) { row.조회수 = v[i]; row.다운로드수 = d[i]; }
    }
  }
  return rows;
}

/** 목록키 → 마지막으로 확인한 수정일 */
export async function loadFavorites() {
  return new Map((await db.favorites.toArray()).map(f => [f.목록키, f.확인수정일]));
}
export const saveFavorite = row => db.favorites.put({ 목록키: row.목록키, 확인수정일: row.수정일 });
export const removeFavorite = key => db.favorites.delete(key);

export const loadKeywords = () => db.keywords.orderBy('id').toArray();
export async function saveKeyword(keyword, version) {
  const updated = await db.keywords.where('검색어').equals(keyword).modify({ 확인차수: version });
  if (!updated) await db.keywords.add({ 검색어: keyword, 확인차수: version });
}
export const removeKeyword = keyword => db.keywords.where('검색어').equals(keyword).delete();

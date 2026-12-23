import { normalizeFormats } from './query.js';

/**
 * 서버와 로컬의 차수를 비교해 달라진 행만 받는다. 로컬이 비어 있으면 전체가 대상이다.
 * 받은 위치를 페이지마다 저장하므로 중간에 끊겨도 이어서 받는다.
 * @param store ./db.js 의 저장소 함수 모음
 * @param remote ./remote.js 의 조회 함수 모음
 */
export async function syncDatasets(store, remote, onProgress) {
  const state = await remote.fetchState();
  const local = await store.getState();
  if (local.version === state.version) return { upToDate: true };

  const resuming = local.pendingVersion === state.version;
  const reset = local.version > state.version || (local.version === 0 && !resuming);
  if (reset) await store.clear();
  const since = reset ? 0 : local.version;
  let cursor = resuming && !reset ? local.cursor : 0;
  await store.setState({ version: since, pendingVersion: state.version, cursor });
  const isFull = since === 0;

  const total = isFull ? state.total : await remote.countChanged(since);
  let done = isFull && cursor > 0 ? await store.count() : 0;
  onProgress?.(done, total);

  let page = await remote.fetchChanged(since, cursor);
  while (page.length) {
    cursor = page[page.length - 1].목록키;
    // 저장하는 동안 다음 페이지를 미리 받는다. 실패는 아래 await 에서 처리한다.
    const next = remote.fetchChanged(since, cursor);
    next.catch(() => {});
    await store.putPage(page.map(r => ({ ...r, 포맷: normalizeFormats(r.포맷) })), cursor);
    done += page.length;
    onProgress?.(Math.min(done, total), total);
    page = await next;
  }

  let removed = 0;
  if (!isFull) {
    for (let after = 0; ;) {
      const keys = await remote.fetchDeleted(since, after);
      if (!keys.length) break;
      removed += await store.deleteKeys(keys);
      after = keys[keys.length - 1];
    }
    // 조회수는 거의 모든 행이 바뀌므로 행을 다시 쓰지 않고 한 덩어리로 따로 저장한다.
    const counts = { k: [], v: [], d: [] };
    for (let after = 0; ;) {
      const c = await remote.fetchCounts(after);
      if (!c.k.length) break;
      for (const f of ['k', 'v', 'd']) counts[f] = counts[f].concat(c[f]);
      after = c.k[c.k.length - 1];
    }
    await store.setCounts(counts);
  }

  const count = await store.count();
  if (!count) throw new Error('서버에서 받은 데이터가 없습니다. 잠시 후 다시 시도해주세요.');
  const added = await store.countAddedSince(since);
  await store.setState({ version: state.version, baseDate: state.baseDate, pendingVersion: 0, cursor: 0 });
  return isFull ? { full: true, total: count } : { added, changed: Math.max(0, total - added), removed };
}

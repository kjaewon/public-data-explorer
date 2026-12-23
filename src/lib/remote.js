import { supabase } from './supabase.js';

const PAGE_SIZE = 1000;
const COUNTS_PAGE_SIZE = 20000;
const COLUMNS = '목록키, 목록명, 제공기관, 분류체계, 목록유형, 포맷, 키워드, 등록일, 수정일, 조회수, 다운로드수, 비용유무, 목록_url, 등록차수, '
  + '설명, 업데이트주기, 차기등록예정일, 이용허락범위, api유형, 신청트래픽, 심의유형';

const TIMEOUT_MS = 20000;

// 일시적 실패나 응답 없는 연결에 대비해 시간을 제한하고 몇 번 다시 시도한다.
async function run(makeRequest) {
  for (let attempt = 1; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const res = await makeRequest().abortSignal(controller.signal);
    clearTimeout(timer);
    if (!res.error) return res;
    if (attempt === 3) {
      throw new Error(controller.signal.aborted
        ? '서버 응답이 너무 늦습니다. 네트워크를 확인하고 다시 시도해주세요.'
        : res.error.message || '서버에 연결하지 못했습니다.');
    }
    await new Promise(r => setTimeout(r, attempt * 1000));
  }
}

export async function fetchState() {
  const { data } = await run(() => supabase.from('sync_state').select('차수, 기준일, 전체건수').limit(1));
  const [state] = data;
  if (!state) throw new Error('서버에 동기화 정보가 없습니다.');
  return { version: state.차수, baseDate: state.기준일, total: state.전체건수 };
}

export async function countChanged(since) {
  const { count } = await run(() => supabase.from('datasets')
    .select('목록키', { count: 'exact', head: true }).gt('변경차수', since));
  return count ?? 0;
}

export async function fetchChanged(since, after) {
  const { data } = await run(() => {
    const q = supabase.from('datasets').select(COLUMNS).gt('목록키', after).order('목록키').limit(PAGE_SIZE);
    return since > 0 ? q.gt('변경차수', since) : q;
  });
  return data;
}

export async function fetchDeleted(since, after) {
  const { data } = await run(() => supabase.from('datasets_deleted').select('목록키')
    .gt('변경차수', since).gt('목록키', after).order('목록키').limit(PAGE_SIZE));
  return data.map(r => r.목록키);
}

export async function fetchCounts(after) {
  const { data } = await run(() => supabase.rpc('get_dataset_counts', { p_after: after, p_limit: COUNTS_PAGE_SIZE }));
  return data;
}

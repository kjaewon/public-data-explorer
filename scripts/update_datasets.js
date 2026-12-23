/**
 * 공공데이터포털 목록개방현황을 Supabase 에 증분 반영한다.
 *
 *   node scripts/update_datasets.js              최신 CSV 를 내려받아 반영
 *   node scripts/update_datasets.js <파일.csv>    직접 받은 CSV 로 반영
 *   옵션: --dry-run  변경 건수만 계산하고 쓰지 않음
 *         --force    삭제 비율 안전장치를 무시
 *
 * .env.local 에 SUPABASE_URL 과 SUPABASE_SERVICE_KEY 가 필요하다.
 * 원본: https://www.data.go.kr/data/15062804/fileData.do
 *
 * 중간에 실패하면 그대로 다시 실행하면 된다. sync_state 의 차수는 마지막에만 올리므로
 * 앱은 반영이 끝난 뒤에야 새 데이터를 받는다.
 */
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const PORTAL = 'https://www.data.go.kr';
const DATASET_ID = '15062804';
const BATCH_SIZE = 500;
const PAGE_SIZE = 1000;
const MIN_ROWS = 50000;
const MAX_DELETE_RATIO = 0.05;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
const csvPath = args.find(a => !a.startsWith('--'));

function loadEnv() {
  const envPath = resolve(dirname(fileURLToPath(import.meta.url)), '../.env.local');
  try {
    for (const line of readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  } catch {
    // .env.local 이 없으면 환경변수만 쓴다
  }
}

async function download() {
  const headers = { 'User-Agent': 'Mozilla/5.0', Referer: `${PORTAL}/data/${DATASET_ID}/fileData.do` };
  const page = await (await fetch(headers.Referer, { headers })).text();
  const detail = page.match(/fn_fileDataDown\('15062804',\s*'([^']+)'/)?.[1];
  if (!detail) throw new Error('포털 페이지에서 파일 식별자를 찾지 못했습니다. CSV 를 직접 받아 경로로 넘겨주세요.');
  const meta = await (await fetch(
    `${PORTAL}/tcs/dss/selectFileDataDownload.do?publicDataPk=${DATASET_ID}&publicDataDetailPk=${detail}&fileDetailSn=1`,
    { headers },
  )).json();
  const fileId = meta.atchFileId ?? meta.fileDataRegistVO?.atchFileId;
  if (!fileId) throw new Error('포털 응답에 첨부파일 ID 가 없습니다. CSV 를 직접 받아 경로로 넘겨주세요.');
  const res = await fetch(`${PORTAL}/cmm/cmm/fileDownload.do?atchFileId=${fileId}&fileDetailSn=1`, { headers });
  if (!res.ok) throw new Error(`파일 다운로드 실패: HTTP ${res.status}`);
  const name = Buffer.from(res.headers.get('content-disposition') ?? '', 'latin1').toString('utf8');
  return { buffer: Buffer.from(await res.arrayBuffer()), name };
}

// 포털 파일은 CP949 로 제공되지만 UTF-8 로 다시 저장한 파일도 받는다.
// Node 의 euc-kr 디코더는 확장 완성형 글자를 지원하지 않아 iconv 를 쓴다.
function decode(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return execFileSync('iconv', ['-f', 'CP949', '-t', 'UTF-8'], { input: buffer, maxBuffer: 2 ** 30 }).toString('utf8');
  }
}

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const text = v => {
  const t = (v ?? '').trim();
  return t === '' || t === '-' ? null : t;
};
const count = v => parseInt(v, 10) || 0;

export function toRecord(src) {
  const content = {
    목록명: text(src['목록명']),
    파일데이터명: text(src['파일데이터명']),
    키워드: text(src['키워드']),
    제공기관: text(src['제공기관']),
    분류체계: text(src['분류체계']),
    목록유형: src['표준데이터여부'] === 'Y' ? 'STD' : text(src['목록유형']),
    포맷: (text(src['확장자(데이터포맷)']) ?? '').split(',').map(s => s.trim()).filter(Boolean),
    포맷_원본: text(src['확장자(데이터포맷)']),
    설명: text(src['설명']),
    등록일: text(src['등록일']),
    수정일: text(src['수정일']),
    업데이트주기: text(src['업데이트 주기']),
    차기등록예정일: text(src['차기 등록 예정일']),
    이용허락범위: text(src['이용허락범위']),
    api유형: text(src['API 유형']),
    신청트래픽: text(src['신청가능 트래픽']),
    심의유형: text(src['심의 유형']),
    비용유무: text(src['비용부과유무']),
    목록_url: text(src['목록 URL']),
  };
  return {
    목록키: Number(src['목록키']),
    ...content,
    내용해시: createHash('md5').update(JSON.stringify(content)).digest('hex').slice(0, 16),
    조회수: count(src['조회수']),
    다운로드수: count(src['다운로드_활용신청건수']),
  };
}

async function retry(label, fn) {
  for (let attempt = 1; ; attempt++) {
    const { data, error } = await fn();
    if (!error) return data;
    if (attempt === 4) throw new Error(`${label}: ${error.message}`);
    await new Promise(r => setTimeout(r, attempt * 2000));
  }
}

async function loadExisting(db) {
  const existing = new Map();
  for (let after = 0; ;) {
    const page = await retry('기존 목록 조회', () => db.from('datasets')
      .select('목록키, 내용해시, 조회수, 다운로드수').gt('목록키', after).order('목록키').limit(PAGE_SIZE));
    if (!page.length) return existing;
    for (const r of page) existing.set(r.목록키, r);
    after = page.at(-1).목록키;
  }
}

async function inBatches(label, items, write) {
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    await retry(label, () => write(items.slice(i, i + BATCH_SIZE)));
    process.stdout.write(`\r${label}: ${Math.min(i + BATCH_SIZE, items.length).toLocaleString()} / ${items.length.toLocaleString()}`);
  }
  if (items.length) process.stdout.write('\n');
}

async function main() {
  loadEnv();
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) throw new Error('SUPABASE_URL 과 SUPABASE_SERVICE_KEY 가 필요합니다.');
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

  const source = csvPath ? { buffer: readFileSync(csvPath), name: basename(csvPath) } : await download();
  const [header, ...lines] = parseCsv(decode(source.buffer).replace(/^\uFEFF/, ''));
  for (const col of ['목록키', '목록명', '등록일', '수정일', '조회수', '목록 URL']) {
    if (!header.includes(col)) throw new Error(`CSV 에 '${col}' 열이 없습니다.`);
  }
  const broken = lines.filter(l => l.length !== header.length || !/^\d+$/.test(l[0])).length;
  if (broken) throw new Error(`열 수나 목록키가 잘못된 행이 ${broken}건 있습니다. 파일을 확인해주세요.`);
  if (lines.length < MIN_ROWS) throw new Error(`행이 ${lines.length}건뿐입니다. 파일이 잘린 것 같습니다.`);

  const records = lines.map(l => toRecord(Object.fromEntries(header.map((h, i) => [h, l[i]]))));
  const keys = new Set(records.map(r => r.목록키));
  if (keys.size !== records.length) throw new Error('목록키가 중복됩니다.');

  // 파일명에 날짜가 없으면 가장 최근 등록일을 쓴다. 수정일은 파일 기준일보다 늦을 수 있다.
  const ymd = source.name.match(/(\d{4})(\d{2})(\d{2})/);
  const 기준일 = ymd ? ymd.slice(1).join('-') : records.reduce((m, r) => (r.등록일 > m ? r.등록일 : m), '');

  const state = await retry('갱신 상태 조회', () => db.from('sync_state').select('*').maybeSingle());
  if (state?.기준일 > 기준일 && !force) throw new Error(`이미 더 최신 자료(${state.기준일})가 반영되어 있습니다.`);
  const 차수 = (state?.차수 ?? 0) + 1;

  const existing = await loadExisting(db);
  const added = [], changed = [], countOnly = [];
  for (const r of records) {
    const old = existing.get(r.목록키);
    if (!old) added.push({ ...r, 등록차수: 차수, 변경차수: 차수 });
    else if (old.내용해시 !== r.내용해시) changed.push({ ...r, 변경차수: 차수 });
    else if (old.조회수 !== r.조회수 || old.다운로드수 !== r.다운로드수) {
      countOnly.push({ 목록키: r.목록키, 조회수: r.조회수, 다운로드수: r.다운로드수 });
    }
  }
  const removed = [...existing.keys()].filter(k => !keys.has(k));

  console.log(`기준일 ${기준일}, ${차수}차 갱신: 신규 ${added.length}, 변경 ${changed.length}, 조회수만 ${countOnly.length}, 삭제 ${removed.length}`);
  if (removed.length > existing.size * MAX_DELETE_RATIO && !force) {
    throw new Error('삭제 대상이 5% 를 넘습니다. 파일이 맞다면 --force 로 다시 실행하세요.');
  }
  if (dryRun) return;
  if (state && !added.length && !changed.length && !countOnly.length && !removed.length) {
    console.log('달라진 내용이 없습니다.');
    return;
  }

  const upsert = batch => db.from('datasets').upsert(batch, { onConflict: '목록키' });
  await inBatches('신규', added, upsert);
  await inBatches('변경', changed, upsert);
  await inBatches('조회수', countOnly, upsert);
  await inBatches('삭제 기록', removed, b => db.from('datasets_deleted').upsert(b.map(k => ({ 목록키: k, 변경차수: 차수 }))));
  await inBatches('삭제', removed, b => db.from('datasets').delete().in('목록키', b));
  // 삭제됐다가 다시 등록된 항목은 삭제 기록에서 뺀다.
  await inBatches('삭제 기록 정리', added.map(r => r.목록키), b => db.from('datasets_deleted').delete().in('목록키', b));

  await retry('갱신 상태 저장', () => db.from('sync_state').upsert({
    id: 1, 차수, 기준일, 전체건수: records.length, 갱신시각: new Date().toISOString(),
  }));
  console.log('완료');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(err => { console.error(`\n${err.message}`); process.exit(1); });
}

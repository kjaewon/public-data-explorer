import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'fs';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

const BATCH_SIZE = 1000;

// ChatGPT 분석에 유용한 핵심 컬럼만 선택 (설명/키워드 제외로 용량 최소화)
const COLUMNS = [
  'id',
  '목록명',
  '제공기관',
  '분류체계',
  '분류체계_대',
  '분류체계_소',
  '목록유형',
  '포맷',
  '수정일',
  '조회수',
  '다운로드수',
  '비용유무',
];

async function exportSlimCSV() {
  console.log('데이터 조회 시작...');

  const { count } = await supabase
    .from('datasets')
    .select('*', { count: 'exact', head: true });

  console.log(`전체 ${count.toLocaleString()}건`);

  const allRows = [];
  let offset = 0;

  while (offset < count) {
    const { data, error } = await supabase
      .from('datasets')
      .select(COLUMNS.join(', '))
      .range(offset, offset + BATCH_SIZE - 1)
      .order('id');

    if (error) throw error;
    if (!data?.length) break;

    allRows.push(...data);
    offset += data.length;
    process.stdout.write(`\r진행: ${allRows.length.toLocaleString()} / ${count.toLocaleString()}건`);

    if (data.length < BATCH_SIZE) break;
  }

  console.log('\n변환 중...');

  const escape = (v) => {
    if (v === null || v === undefined) return '';
    const str = Array.isArray(v) ? v.join('|') : String(v);
    if (str.includes(',') || str.includes('\n') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    COLUMNS.join(','),
    ...allRows.map(row => COLUMNS.map(h => escape(row[h])).join(',')),
  ];

  const csvContent = csvLines.join('\n');
  const outputPath = './datasets_export_slim2.csv';
  writeFileSync(outputPath, '﻿' + csvContent, 'utf8'); // BOM: 엑셀 한글 깨짐 방지

  const sizeMB = (Buffer.byteLength(csvContent, 'utf8') / 1024 / 1024).toFixed(1);
  console.log(`✅ 완료: ${outputPath} (${allRows.length.toLocaleString()}건)`);
  console.log(`   파일 크기: ${sizeMB} MB`);
  console.log(`   포함 컬럼: ${COLUMNS.join(', ')}`);
  console.log(`   제외 컬럼: 파일데이터명, 포맷_원본, 목록_url, 설명, 키워드`);
}

exportSlimCSV().catch(e => {
  console.error('오류:', e.message);
  process.exit(1);
});

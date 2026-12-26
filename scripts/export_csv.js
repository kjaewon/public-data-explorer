import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'fs';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY  // service key: RLS 우회하여 전체 데이터 접근
);

const BATCH_SIZE = 1000;

async function exportCSV() {
  console.log('데이터 조회 시작...');

  // 전체 건수 확인
  const { count } = await supabase
    .from('datasets')
    .select('*', { count: 'exact', head: true });

  console.log(`전체 ${count.toLocaleString()}건`);

  const allRows = [];
  let offset = 0;

  while (offset < count) {
    const { data, error } = await supabase
      .from('datasets')
      .select('*')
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

  // 헤더 추출 (첫 번째 행 기준)
  const headers = Object.keys(allRows[0]);

  // CSV 변환
  const escape = (v) => {
    if (v === null || v === undefined) return '';
    const str = Array.isArray(v) ? v.join('|') : String(v);
    // 쉼표, 줄바꿈, 따옴표가 있으면 따옴표로 감싸기
    if (str.includes(',') || str.includes('\n') || str.includes('"')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.join(','),
    ...allRows.map(row => headers.map(h => escape(row[h])).join(',')),
  ];

  const csvContent = csvLines.join('\n');
  const outputPath = './datasets_export.csv';
  writeFileSync(outputPath, '﻿' + csvContent, 'utf8'); // BOM 추가 (엑셀 한글 깨짐 방지)

  console.log(`✅ 완료: ${outputPath} (${allRows.length.toLocaleString()}건)`);
  console.log(`   파일 크기: ${(Buffer.byteLength(csvContent, 'utf8') / 1024 / 1024).toFixed(1)} MB`);
}

exportCSV().catch(e => {
  console.error('오류:', e.message);
  process.exit(1);
});

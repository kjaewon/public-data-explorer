-- 증분 동기화와 신규 등록순 정렬을 위한 추가 컬럼·테이블.
-- 기존 컬럼과 id 는 바꾸지 않으므로 이전 버전 앱과 웹은 그대로 동작한다.

-- 목록키: 포털의 고정 식별자(URL 의 /data/{목록키}/). id 는 재적재하면 바뀌므로 동기화 기준으로 쓸 수 없다.
ALTER TABLE public.datasets
  ADD COLUMN 목록키        TEXT,
  ADD COLUMN 등록일        TEXT,
  ADD COLUMN 업데이트주기   TEXT,
  ADD COLUMN 차기등록예정일 TEXT,
  ADD COLUMN 이용허락범위   TEXT,
  ADD COLUMN api유형       TEXT,
  ADD COLUMN 신청트래픽     TEXT,
  ADD COLUMN 심의유형      TEXT,
  ADD COLUMN 내용해시      TEXT,                        -- 조회수·다운로드수를 뺀 내용의 해시
  ADD COLUMN 등록차수      INTEGER NOT NULL DEFAULT 1,  -- 이 DB 에 처음 들어온 갱신 차수
  ADD COLUMN 변경차수      INTEGER NOT NULL DEFAULT 1;  -- 내용이 마지막으로 바뀐 갱신 차수

-- 테이블을 한 번만 다시 쓰면서 URL 에서 키를 채운다.
ALTER TABLE public.datasets
  ALTER COLUMN 목록키 TYPE BIGINT USING substring(목록_url from '/data/(\d+)/')::bigint;
ALTER TABLE public.datasets ALTER COLUMN 목록키 SET NOT NULL;

-- 조회수·다운로드수를 포함해 get_dataset_counts 가 인덱스만 읽게 한다.
CREATE UNIQUE INDEX idx_datasets_목록키 ON public.datasets (목록키) INCLUDE (조회수, 다운로드수);
CREATE INDEX idx_datasets_변경차수 ON public.datasets (변경차수, 목록키);

CREATE TABLE public.datasets_deleted (
  목록키   BIGINT PRIMARY KEY,
  변경차수 INTEGER NOT NULL
);
CREATE INDEX idx_datasets_deleted_차수 ON public.datasets_deleted (변경차수, 목록키);

-- 한 행만 존재한다. 갱신 스크립트가 모든 행을 쓴 뒤 마지막에 차수를 올린다.
CREATE TABLE public.sync_state (
  id       INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  차수     INTEGER NOT NULL,
  기준일   TEXT,
  전체건수 INTEGER NOT NULL,
  갱신시각 TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.datasets_deleted ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "public read" ON public.datasets_deleted FOR SELECT USING (true);
CREATE POLICY "public read" ON public.sync_state FOR SELECT USING (true);
GRANT SELECT ON public.datasets_deleted, public.sync_state TO anon, authenticated;
GRANT ALL ON public.datasets_deleted, public.sync_state TO service_role;

-- 조회수·다운로드수는 거의 모든 행이 매번 바뀌므로 내용과 분리해 작게 내려준다.
CREATE FUNCTION public.get_dataset_counts(p_after BIGINT, p_limit INTEGER DEFAULT 20000)
RETURNS JSON LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT json_build_object(
    'k', coalesce(json_agg(목록키), '[]'::json),
    'v', coalesce(json_agg(조회수), '[]'::json),
    'd', coalesce(json_agg(다운로드수), '[]'::json))
  FROM (
    SELECT 목록키, 조회수, 다운로드수 FROM datasets
    WHERE 목록키 > p_after ORDER BY 목록키 LIMIT least(p_limit, 20000)
  ) t;
$$;
GRANT EXECUTE ON FUNCTION public.get_dataset_counts(BIGINT, INTEGER) TO anon, authenticated;

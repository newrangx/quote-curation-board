-- 글반장 문장 큐레이션 · 폰/PC 동기화
-- Supabase 프로젝트 ecwrolumnuajrkqmzeds 의 SQL Editor 에서 한 번 실행하면
-- 담기(selected)·건너뛰기(skipped)·노션 추가(notion) 상태가 기기끼리 같이 저장됩니다.
-- 실행 전에는 브라우저 localStorage 에만 저장됩니다.

create table if not exists public.qc_state (
  space text not null default 'newrang',
  kind text not null,          -- 'skipped' | 'selected' | 'notion'
  item_id text not null,
  updated_at timestamptz not null default now(),
  primary key (space, kind, item_id)
);

alter table public.qc_state enable row level security;

drop policy if exists "qc_state read" on public.qc_state;
create policy "qc_state read" on public.qc_state for select using (true);

drop policy if exists "qc_state write" on public.qc_state;
create policy "qc_state write" on public.qc_state for insert with check (true);

drop policy if exists "qc_state update" on public.qc_state;
create policy "qc_state update" on public.qc_state for update using (true) with check (true);

drop policy if exists "qc_state delete" on public.qc_state;
create policy "qc_state delete" on public.qc_state for delete using (true);

grant select, insert, update, delete on public.qc_state to anon;

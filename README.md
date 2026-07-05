# 色卡工作室

一个中文在线色卡工具，可手动建立色卡、从图片提取色卡与渐变、模拟常见色盲视觉、检查 WCAG 对比度，并在配置 Supabase 后同步到云端。

## 本地运行

```bash
npm install
npm run dev
```

## Supabase

复制 `.env.example` 为 `.env.local`，填入：

```bash
VITE_SUPABASE_URL=你的 Supabase URL
VITE_SUPABASE_ANON_KEY=你的 anon key
```

建表 SQL：

```sql
create table public.palettes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  colors jsonb not null,
  source_type text not null check (source_type in ('manual', 'image', 'gradient')),
  source_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.palettes enable row level security;

create policy "Users can read own palettes"
on public.palettes for select
using (auth.uid() = user_id);

create policy "Users can insert own palettes"
on public.palettes for insert
with check (auth.uid() = user_id);

create policy "Users can update own palettes"
on public.palettes for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own palettes"
on public.palettes for delete
using (auth.uid() = user_id);
```

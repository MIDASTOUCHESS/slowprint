-- Projekt do przeglądu po sprawdzeniu 01-check.sql. Zatrzymuje się przy istniejących politykach.
begin;
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 order_code text unique not null, created_at timestamptz not null default now(),
 user_id uuid references auth.users(id) on delete set null,
 customer_name text not null, customer_email text not null, customer_phone text,
 stl_link text, notes text, items jsonb not null check(jsonb_typeof(items)='array'),
 total_gross numeric(12,2) not null check(total_gross>=0),
 status text not null default 'Wysłano do weryfikacji'
);
do $$ begin
 if exists(select from pg_policies where schemaname='public' and tablename='orders') then
 raise exception 'Istnieją polityki orders. Wymagany przegląd i dopasowanie.';
 end if;
end $$;
alter table public.orders enable row level security;
revoke all on public.orders from public, anon, authenticated;
grant select(user_id,order_code,created_at,status,items,total_gross) on public.orders to authenticated;
grant insert(order_code,user_id,customer_name,customer_email,customer_phone,stl_link,notes,items,total_gross,status) on public.orders to anon,authenticated;
create policy orders_read_self on public.orders for select to authenticated
 using (user_id=(select auth.uid()));
create policy orders_insert_self on public.orders for insert to authenticated
 with check (user_id=(select auth.uid()) and status='Wysłano do weryfikacji');
create policy orders_insert_guest on public.orders for insert to anon
 with check (user_id is null and status='Wysłano do weryfikacji');
create index if not exists orders_owner_time on public.orders(user_id,created_at desc);
commit;

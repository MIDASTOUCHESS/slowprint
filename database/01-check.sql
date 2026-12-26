select to_regclass('public.orders') as orders;
select relrowsecurity from pg_class where oid=to_regclass('public.orders');
select * from pg_policies where schemaname='public' and tablename='orders';
select column_name,data_type,is_nullable,column_default from information_schema.columns where table_schema='public' and table_name='orders';
select grantee,privilege_type from information_schema.role_table_grants where table_schema='public' and table_name='orders';

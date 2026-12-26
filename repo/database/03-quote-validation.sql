-- Phase 1: retain compatibility with the deployed app. No existing records modified.
create or replace function public.validate_order_quote(p_items jsonb, p_total numeric, p_strict boolean default true)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog as $$
declare
  i jsonb; b jsonb; item_id text; qty numeric; basis_qty numeric; unit numeric;
  eff numeric; density numeric; cost numeric; speed numeric; power numeric;
  tf numeric; pm numeric; hrs numeric; net numeric; expected numeric;
  total numeric:=0; mat text; q text; express boolean; fixed_bin boolean;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or p_total is null
     or p_total::text in ('NaN','Infinity','-Infinity') or p_total <= 0 then return false; end if;
  if jsonb_array_length(p_items) not between 1 and 200 or octet_length(p_items::text)>1048576 then return false; end if;
  for i in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(i) is distinct from 'object' or jsonb_typeof(i->'qty') is distinct from 'number'
       or jsonb_typeof(i->'unitPriceGross') is distinct from 'number' or jsonb_typeof(i->'id') is distinct from 'string' then return false; end if;
    item_id:=i->>'id'; qty:=(i->>'qty')::numeric; unit:=(i->>'unitPriceGross')::numeric;
    if qty<>trunc(qty) or qty<1 or qty>5000 or unit<=0 or unit>99999999.99 then return false; end if;
    expected:=case item_id when 'p1' then 18 when 'p2' then 24 when 'p3' then 35 when 'p4' then 29 when 'p5' then 15 else null end;
    if expected is not null then
      if unit<>expected then return false; end if;
    elsif item_id like 'stl-%' or item_id like 'bin-%' then
      fixed_bin:=i ? 'quoteVolume';
      b:=i->'stlBasis';
      if fixed_bin or b is not null then
        mat:=i->>'materialId';
        select v.d,v.c,v.s,v.p into density,cost,speed,power from (values
          ('pla',1.24,40,1.0,0.15),('petg',1.28,45,0.8,0.18),('abs',1.05,50,0.8,0.33),
          ('absplus',1.06,65,0.8,0.33),('asa',1.05,118,0.8,0.33),('tpu',1.22,149,0.4,0.15)
        ) v(id,d,c,s,p) where v.id=mat;
        if not found then return false; end if;
        if fixed_bin then
          if item_id not like 'bin-live-%' or jsonb_typeof(i->'quoteVolume') is distinct from 'number' then return false; end if;
          eff:=(i->>'quoteVolume')::numeric; basis_qty:=1; tf:=1; pm:=1; express:=false;
        else
          if jsonb_typeof(b) is distinct from 'object' or jsonb_typeof(b->'eff') is distinct from 'number'
            or jsonb_typeof(b->'qty') is distinct from 'number' or jsonb_typeof(b->'exp') is distinct from 'boolean' then return false; end if;
          eff:=(b->>'eff')::numeric; basis_qty:=(b->>'qty')::numeric; express:=(b->>'exp')::boolean;
          q:=b->>'qKey';
          tf:=case q when 'draft' then .78 when 'std' then 1 when 'fine' then 1.38 else null end;
          pm:=case q when 'draft' then .95 when 'std' then 1 when 'fine' then 1.10 else null end;
          if tf is null or basis_qty<>trunc(basis_qty) or basis_qty not between 1 and 5000 or (p_strict and basis_qty<>qty) then return false; end if;
        end if;
        if eff<=0 or eff>100000000 then return false; end if;
        hrs:=eff/(26*speed)*tf+.12;
        net:=(eff*density/1000*cost*(case when basis_qty<=5 then 1.4 when basis_qty<=100 then 1.2 else 1.1 end)
          +.3999*hrs+power*1.2*hrs)*pm*basis_qty*(1+case when basis_qty>=500 then .08 when basis_qty>=100 then .12 else .22 end)
          +case when basis_qty<=5 then 30 else greatest(10,basis_qty*1.2) end;
        if express then net:=net*1.2; end if;
        if basis_qty=1 then net:=greatest(net,30); end if;
        expected:=net*1.23/basis_qty;
        if fixed_bin then expected:=round(expected,2); end if;
        if abs(unit-expected)>(case when fixed_bin then .000001 else .00001 end) then return false; end if;
      elsif p_strict or (item_id like 'bin-live-%') then return false;
      -- old cached calculator items without geometry basis remain provisional until deployment.
      end if;
    else return false;
    end if;
    total:=total+round(unit*qty,2);
  end loop;
  return abs(total-p_total)<.005;
exception when data_exception then return false;
end;
$$;
revoke all on function public.validate_order_quote(jsonb,numeric,boolean) from public, anon, authenticated;
grant execute on function public.validate_order_quote(jsonb,numeric,boolean) to anon,authenticated,service_role;

create or replace function public.enforce_order_quote()
returns trigger language plpgsql security invoker set search_path=pg_catalog as $$
begin
  if not public.validate_order_quote(new.items,new.total_gross,false) then
    raise exception 'Invalid order quote' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_order_quote() from public,anon,authenticated;
create trigger enforce_order_quote_before_insert before insert on public.orders
for each row execute function public.enforce_order_quote();

-- Atomic smoke test: abort migration if the expected behavior differs.
do $$
begin
  if not public.validate_order_quote('[{"id":"p1","qty":2,"unitPriceGross":18}]',36,true)
    or public.validate_order_quote('[{"id":"p1","qty":2,"unitPriceGross":1}]',2,true)
    or public.validate_order_quote('[{"id":"p1","qty":2,"unitPriceGross":18}]',35,true)
    or public.validate_order_quote('[{"id":"p1","qty":-1,"unitPriceGross":18}]',18,true)
    or public.validate_order_quote('[{"id":"stl-example","qty":1,"unitPriceGross":1}]',1,true)
    or public.validate_order_quote(null,1,true)
    then raise exception 'Quote validator self-test failed'; end if;
end $$;

-- Manual follow-up to 04-price-version.sql. Reapply 04 to revert the function.
-- Validate the gallery's fixed per-unit estimates independently of client geometry.
begin;
create or replace function public.validate_order_quote(p_items jsonb, p_total numeric, p_strict boolean default true)
returns boolean language plpgsql immutable security invoker set search_path = pg_catalog as $$
declare
  variant_name text;
  i jsonb; b jsonb; item_id text; qty numeric; basis_qty numeric; unit numeric;
  eff numeric; density numeric; cost numeric; speed numeric; power numeric;
  tf numeric; pm numeric; hrs numeric; net numeric; expected numeric;
  total numeric:=0; rate_version text; mat text; q text; express boolean; fixed_bin boolean;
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
    if item_id like 'sp-%' then
      select model.price, model.title || ' · ' || tone.label into expected, variant_name
      from (values
        ('06','Kolumny',76.54),
        ('09','Muszla',49.97),
        ('07c','Plaster',54.30),
        ('05','Tarasy',91.10),
        ('01','Orbita',52.62),
        ('02','Fala',53.65),
        ('03','Poczta',73.53),
        ('15','Rondo',62.72),
        ('10b','Tulipan',53.74),
        ('16','Pracownia',109.72),
        ('11','Owal',55.00),
        ('13','Paleta',82.65)
      ) as model(code,title,price)
      cross join (values
        ('ivory','Kość słoniowa'),
        ('orange','Słoneczna pomarańcz'),
        ('klein','Błękit Klein'),
        ('olive','Oliwkowa zieleń'),
        ('sakura','Różowy Sakura'),
        ('lavender','Lawendowy fiolet')
      ) as tone(code,label)
      where item_id = 'sp-' || model.code || '-' || tone.code
        and i->>'colorId' = tone.code;
      if not found or unit is distinct from expected or i->>'materialId' is distinct from 'pla'
        or i->>'name' is distinct from variant_name then return false; end if;
    elsif expected is not null then
      if unit<>expected then return false; end if;
    elsif item_id like 'stl-%' or item_id like 'bin-%' then
      fixed_bin:=i ? 'quoteVolume';
      b:=i->'stlBasis';
      if fixed_bin or b is not null then
        mat:=i->>'materialId';
        rate_version := coalesce(i->>'quotePriceVersion', '1');
        if rate_version not in ('1','2') then return false; end if;
        if rate_version = '2' and (mat is null or mat not in ('pla','petg')) then return false; end if;
        select v.d,v.c,v.s,v.p into density,cost,speed,power from (values
          ('pla',1.24,40,1.0,0.15),('petg',1.28,45,0.8,0.18),('abs',1.05,50,0.8,0.33),
          ('absplus',1.06,65,0.8,0.33),('asa',1.05,118,0.8,0.33),('tpu',1.22,149,0.4,0.15)
        ) v(id,d,c,s,p) where v.id=mat;
        if not found then return false; end if;
        if rate_version = '2' then
          cost := case mat when 'pla' then 70 when 'petg' then 60 end;
        end if;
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

do $tests$
declare sample jsonb := '[{"id":"sp-06-orange","name":"Kolumny · Słoneczna pomarańcz","materialId":"pla","colorId":"orange","qty":2,"unitPriceGross":76.54}]';
begin
  if not public.validate_order_quote(sample,153.08,true)
    or public.validate_order_quote(jsonb_set(sample,'{0,unitPriceGross}','1'),2,true)
    or public.validate_order_quote(jsonb_set(sample,'{0,colorId}','"olive"'),153.08,true)
    or public.validate_order_quote(sample,76.54,false)
    or not public.validate_order_quote('[{"id":"p4","qty":1,"unitPriceGross":29}]',29,true)
  then raise exception 'Gallery price validation failed'; end if;
end;
$tests$;
commit;

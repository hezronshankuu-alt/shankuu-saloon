-- Shankuu Salon: enable booking at any time of day (24/7).
-- Services may finish after midnight; overlap checks use start_at/end_at.
alter table public.bookings drop constraint if exists bookings_check1;
alter table public.bookings drop constraint if exists bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap
exclude using gist (tstzrange(start_at,end_at,'[)') with &&)
where (status in ('pending','confirmed'));

create or replace function public.create_public_booking(
  p_service_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_appointment_date date,
  p_start_time time,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_notes text default ''
)
returns table(booking_reference text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service public.services%rowtype;
  v_ref text;
begin
  if char_length(trim(p_customer_name)) < 2 or char_length(p_customer_name) > 100 then
    raise exception 'invalid_customer';
  end if;
  if char_length(p_customer_phone) < 7 or char_length(p_customer_phone) > 25 then
    raise exception 'invalid_phone';
  end if;
  if char_length(coalesce(p_notes,'')) > 500 then raise exception 'invalid_notes'; end if;
  if p_appointment_date < (now() at time zone 'Africa/Dar_es_Salaam')::date then
    raise exception 'invalid_date';
  end if;
  select * into v_service from public.services where id=p_service_id and active=true;
  if not found then raise exception 'service_unavailable'; end if;
  if p_end_at <= p_start_at or p_end_at-p_start_at <> make_interval(mins=>v_service.duration_minutes) then
    raise exception 'invalid_duration';
  end if;
  if (p_start_at at time zone 'Africa/Dar_es_Salaam')::date <> p_appointment_date
    or (p_start_at at time zone 'Africa/Dar_es_Salaam')::time <> p_start_time then
    raise exception 'invalid_local_time';
  end if;
  if p_start_at < now() - interval '1 minute' then
    raise exception 'invalid_date';
  end if;
  if exists (
    select 1 from public.bookings b
    where b.status in ('pending','confirmed')
      and tstzrange(b.start_at,b.end_at,'[)') && tstzrange(p_start_at,p_end_at,'[)')
  ) then raise exception 'slot_unavailable'; end if;

  insert into public.bookings(
    service_id,customer_name,customer_phone,appointment_date,start_time,end_time,
    start_at,end_at,price_tzs,deposit_due_tzs,notes,status,payment_status
  ) values (
    v_service.id,trim(p_customer_name),trim(p_customer_phone),p_appointment_date,
    p_start_time,(p_end_at at time zone 'Africa/Dar_es_Salaam')::time,
    p_start_at,p_end_at,v_service.price_tzs,ceil(v_service.price_tzs/2.0)::integer,
    nullif(trim(coalesce(p_notes,'')),''),'pending','unpaid'
  ) returning bookings.booking_reference into v_ref;
  return query select v_ref;
end;
$$;

revoke all on function public.create_public_booking(uuid,text,text,date,time,timestamptz,timestamptz,text) from public;
grant execute on function public.create_public_booking(uuid,text,text,date,time,timestamptz,timestamptz,text) to anon, authenticated;

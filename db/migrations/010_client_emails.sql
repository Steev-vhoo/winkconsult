-- Emails sent to clients (booking received / confirmed / cancelled, payment received, payment link,
-- enquiry received), so staff can see what each client was sent and nothing is sent twice by accident.
create table if not exists client_emails (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid references bookings(id) on delete cascade,
  enquiry_id   uuid references enquiries(id) on delete cascade,
  kind         text not null,
  to_email     text not null,
  subject      text not null default '',
  status       text not null check (status in ('sent', 'failed')),
  error        text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists client_emails_booking_idx on client_emails(booking_id, created_at desc);
create index if not exists client_emails_enquiry_idx on client_emails(enquiry_id, created_at desc);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'alter table client_emails enable row level security';
  end if;
end $$;

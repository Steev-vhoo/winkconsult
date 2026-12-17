-- Reviews & testimonials: added by staff, or sent from the website (held for approval).
create table if not exists testimonials (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  detail      text not null default '',          -- e.g. "RN, now working in the UK"
  quote       text not null,
  rating      int check (rating between 1 and 5),
  photo_url   text,
  status      text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  source      text not null default 'website' check (source in ('website', 'staff')),
  featured    boolean not null default false,     -- shown first, and on the home page
  sort_order  int not null default 100,
  contact     text not null default '',          -- phone or email the reviewer gave (never shown publicly)
  ip_hash     text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists testimonials_status_idx on testimonials(status, featured desc, sort_order, created_at desc);

-- Online payments through Paystack. Amounts are in pesewas (GH₵ 1 = 100).
alter table classes  add column if not exists fee_pesewas int check (fee_pesewas is null or fee_pesewas > 0);
alter table bookings add column if not exists amount_pesewas int check (amount_pesewas is null or amount_pesewas > 0);
alter table bookings add column if not exists pay_token text;         -- secret in the client's payment link
alter table bookings add column if not exists paid_at timestamptz;

create table if not exists payments (
  id              uuid primary key default gen_random_uuid(),
  booking_id      uuid references bookings(id) on delete set null,
  reference       text not null unique,
  amount_pesewas  int not null,
  currency        text not null default 'GHS',
  email           text not null default '',
  status          text not null default 'pending' check (status in ('pending', 'success', 'failed', 'abandoned')),
  channel         text not null default '',      -- card, mobile_money, bank...
  paid_at         timestamptz,
  gateway_message text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists payments_booking_idx on payments(booking_id, created_at desc);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'alter table testimonials enable row level security';
    execute 'alter table payments enable row level security';
  end if;
end $$;

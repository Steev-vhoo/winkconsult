-- Short, timely announcements / adverts shown on the Home and Updates pages
-- (e.g. "The MOH International Clearance portal is now open").
create table if not exists announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  message      text not null default '',
  style        text not null default 'info' check (style in ('info', 'urgent', 'good')),
  link_url     text,
  link_label   text not null default '',
  image_url    text,
  pinned       boolean not null default false,
  show_in_bar  boolean not null default false,
  starts_on    date,
  ends_on      date,
  published    boolean not null default true,
  author_id    uuid references users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists announcements_live_idx on announcements (published, starts_on, ends_on);

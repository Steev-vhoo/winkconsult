-- Where the person booking is based: 'Ghana', or 'Diaspora' plus the country they named.
alter table bookings add column if not exists location text not null default '';

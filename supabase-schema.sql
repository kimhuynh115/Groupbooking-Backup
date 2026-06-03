create table if not exists public.gb_users (
    id bigserial primary key,
    username text not null unique,
    password_hash text not null,
    role text not null default 'user' check (role in ('admin', 'user')),
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.gb_sessions (
    token_hash text primary key,
    user_id bigint not null references public.gb_users(id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);

create table if not exists public.gb_ocr_requests (
    id bigserial primary key,
    request_no text unique,
    user_id bigint references public.gb_users(id) on delete set null,
    created_by text not null,
    created_at timestamptz not null default now(),
    datetime_text text,
    flight1 text,
    flight2 text,
    pax integer,
    ow_avg numeric,
    rt_avg numeric,
    round_trip_avg numeric,
    ow_selected_class text,
    ow_selected_fare numeric,
    rt_selected_class text,
    rt_selected_fare numeric,
    selected_round_trip_fare numeric,
    ocr_text1 text,
    ocr_text2 text
);

alter table public.gb_ocr_requests
    add column if not exists currency1 text default 'VND',
    add column if not exists currency2 text default 'VND';

create index if not exists gb_ocr_requests_created_at_idx
    on public.gb_ocr_requests(created_at desc);

create or replace function public.set_updated_at()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

drop trigger if exists gb_users_set_updated_at on public.gb_users;

create trigger gb_users_set_updated_at
before update on public.gb_users
for each row
execute function public.set_updated_at();

alter table public.gb_users enable row level security;
alter table public.gb_sessions enable row level security;
alter table public.gb_ocr_requests enable row level security;

-- Shamba Link marketplace schema
-- Run this once in the Supabase SQL Editor for the project.

create table if not exists public.products (
    id uuid primary key default gen_random_uuid(),
    seller_id uuid not null references auth.users (id) on delete cascade,
    seller_name text not null check (char_length(trim(seller_name)) between 2 and 100),
    product_name text not null check (char_length(trim(product_name)) between 2 and 120),
    product_type text not null check (char_length(trim(product_type)) between 2 and 60),
    price text not null check (char_length(trim(price)) between 2 and 80),
    county text not null check (char_length(trim(county)) between 2 and 60),
    description text not null default '' check (char_length(description) <= 1200),
    phone text not null check (phone ~ '^254[17][0-9]{8}$'),
    has_whatsapp boolean not null default false,
    contact_consent_at timestamptz not null,
    image_path text not null,
    status text not null default 'pending' check (status in ('pending', 'active', 'rejected')),
    created_at timestamptz not null default now()
);

alter table public.products
    add column if not exists quantity_available integer not null default 0
        constraint products_quantity_available_check check (quantity_available >= 0),
    add column if not exists is_available boolean not null default true;

create table if not exists public.farmer_profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null check (char_length(trim(full_name)) between 2 and 100),
    farm_name text not null default '',
    county text not null default '',
    location text not null default '',
    description text not null default '' check (char_length(description) <= 1200),
    profile_image_path text not null default '',
    verified boolean not null default false,
    completed_orders integer not null default 0
        constraint farmer_profiles_completed_orders_check check (completed_orders >= 0),
    average_rating numeric(3,2) not null default 0
        constraint farmer_profiles_average_rating_check check (average_rating between 0 and 5),
    fulfilment_rate numeric(5,2) not null default 0
        constraint farmer_profiles_fulfilment_rate_check check (fulfilment_rate between 0 and 100),
    trust_score numeric(5,2) not null default 0
        constraint farmer_profiles_trust_score_check check (trust_score between 0 and 100),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.farmer_profiles enable row level security;
revoke all on table public.farmer_profiles from anon, authenticated;
grant select on table public.farmer_profiles to anon, authenticated;
grant insert (id, full_name, farm_name, county, location, description, profile_image_path)
    on table public.farmer_profiles to authenticated;
grant update (full_name, farm_name, county, location, description, profile_image_path)
    on table public.farmer_profiles to authenticated;

drop policy if exists "Public can read farmer profiles" on public.farmer_profiles;
create policy "Public can read farmer profiles"
    on public.farmer_profiles for select
    to anon, authenticated
    using (true);

drop policy if exists "Farmers manage their own profile" on public.farmer_profiles;
create policy "Farmers manage their own profile"
    on public.farmer_profiles for insert
    to authenticated
    with check (id = (select auth.uid()));

drop policy if exists "Farmers update their own profile" on public.farmer_profiles;
create policy "Farmers update their own profile"
    on public.farmer_profiles for update
    to authenticated
    using (id = (select auth.uid()))
    with check (id = (select auth.uid()));

create or replace function public.calculate_farmer_trust(
    p_verified boolean,
    p_completed_orders integer,
    p_average_rating numeric,
    p_fulfilment_rate numeric
)
returns numeric
language sql
immutable
as $$
    select round(
        (case when p_verified then 25 else 0 end)
        + least(greatest(coalesce(p_completed_orders, 0), 0), 100) * 0.25
        + least(greatest(coalesce(p_average_rating, 0), 0), 5) / 5 * 30
        + least(greatest(coalesce(p_fulfilment_rate, 0), 0), 100) * 0.20,
        2
    );
$$;

revoke all on function public.calculate_farmer_trust(boolean, integer, numeric, numeric) from public;
grant execute on function public.calculate_farmer_trust(boolean, integer, numeric, numeric) to authenticated;

create or replace function public.update_farmer_profile_timestamp()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
    if tg_op = 'INSERT' then
        -- Verification and reputation metrics are maintained by trusted backend workflows.
        new.verified := false;
        new.completed_orders := 0;
        new.average_rating := 0;
        new.fulfilment_rate := 0;
        new.trust_score := 0;
    elsif auth.uid() is not null and (
        new.verified is distinct from old.verified
        or new.completed_orders is distinct from old.completed_orders
        or new.average_rating is distinct from old.average_rating
        or new.fulfilment_rate is distinct from old.fulfilment_rate
        or new.trust_score is distinct from old.trust_score
    ) then
        raise exception 'Farmer reputation fields can only be changed by a moderator.';
    end if;

    new.updated_at = now();
    new.trust_score = public.calculate_farmer_trust(
        coalesce(new.verified, false),
        coalesce(new.completed_orders, 0),
        coalesce(new.average_rating, 0),
        coalesce(new.fulfilment_rate, 0)
    );
    return new;
end;
$$;

revoke all on function public.update_farmer_profile_timestamp() from public;

drop trigger if exists update_farmer_profile_timestamp on public.farmer_profiles;
create trigger update_farmer_profile_timestamp
    before insert or update on public.farmer_profiles
    for each row execute function public.update_farmer_profile_timestamp();

-- Create a public farmer profile after Supabase Auth creates an account.
create or replace function public.create_farmer_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.farmer_profiles (id, full_name)
    values (
        new.id,
        case
            when char_length(trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''))) between 2 and 100
                then trim(new.raw_user_meta_data ->> 'full_name')
            when char_length(split_part(coalesce(new.email, ''), '@', 1)) between 2 and 100
                then split_part(new.email, '@', 1)
            else 'New farmer'
        end
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

revoke all on function public.create_farmer_profile_for_new_user() from public, anon, authenticated;
drop trigger if exists create_farmer_profile_after_signup on auth.users;
create trigger create_farmer_profile_after_signup
    after insert on auth.users
    for each row execute function public.create_farmer_profile_for_new_user();

-- Backfill profiles for accounts that existed before this setup was run.
insert into public.farmer_profiles (id, full_name)
select
    u.id,
    case
        when char_length(trim(coalesce(u.raw_user_meta_data ->> 'full_name', ''))) between 2 and 100
            then trim(u.raw_user_meta_data ->> 'full_name')
        when char_length(split_part(coalesce(u.email, ''), '@', 1)) between 2 and 100
            then split_part(u.email, '@', 1)
        else 'New farmer'
    end
from auth.users u
on conflict (id) do nothing;

create table if not exists public.orders (
    id uuid primary key default gen_random_uuid(),
    buyer_id uuid references auth.users (id) on delete set null,
    buyer_name text not null check (char_length(trim(buyer_name)) between 2 and 100),
    buyer_phone text not null,
    delivery_address text not null check (char_length(trim(delivery_address)) between 5 and 300),
    county text not null check (char_length(trim(county)) between 2 and 60),
    delivery_method text not null,
    payment_method text not null,
    payment_status text not null default 'pending'
        check (payment_status in ('pending', 'confirmed', 'failed', 'refunded')),
    order_status text not null default 'placed'
        check (order_status in ('placed', 'processing', 'ready', 'in_transit', 'delivered', 'cancelled')),
    total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
    id uuid primary key default gen_random_uuid(),
    order_id uuid not null references public.orders (id) on delete cascade,
    product_id uuid references public.products (id) on delete set null,
    farmer_id uuid references auth.users (id) on delete set null,
    product_name text not null,
    unit_price numeric(12,2) not null check (unit_price >= 0),
    quantity integer not null check (quantity > 0),
    line_total numeric(12,2) not null check (line_total >= 0)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on table public.orders from anon, authenticated;
revoke all on table public.order_items from anon, authenticated;
grant select on table public.orders to authenticated;
grant select on table public.order_items to authenticated;

drop policy if exists "Buyers read their own orders" on public.orders;
create policy "Buyers read their own orders"
    on public.orders for select
    to authenticated
    using (
        buyer_id = (select auth.uid())
        or exists (
            select 1 from public.order_items oi
            where oi.order_id = orders.id and oi.farmer_id = (select auth.uid())
        )
    );

-- Client-side order writes stay disabled until checkout uses a server-side
-- function that validates products and calculates totals from trusted data.
drop policy if exists "Buyers create their own orders" on public.orders;

drop policy if exists "Buyers read their own order items" on public.order_items;
create policy "Buyers read their own order items"
    on public.order_items for select
    to authenticated
    using (
        exists (
            select 1 from public.orders o
            where o.id = order_items.order_id
            and (
                o.buyer_id = (select auth.uid())
                or order_items.farmer_id = (select auth.uid())
            )
        )
    );

drop policy if exists "Buyers add items to their own orders" on public.order_items;

create index if not exists products_active_created_idx
    on public.products (status, created_at desc);

create index if not exists products_seller_created_idx
    on public.products (seller_id, created_at desc);

alter table public.products enable row level security;

revoke all on table public.products from anon, authenticated;
grant select on table public.products to anon, authenticated;
grant insert, update, delete on table public.products to authenticated;

drop policy if exists "Read active products and own listings" on public.products;
create policy "Read active products and own listings"
    on public.products for select
    to anon, authenticated
    using (status = 'active' or seller_id = (select auth.uid()));

drop policy if exists "Farmers create their own pending listings" on public.products;
create policy "Farmers create their own pending listings"
    on public.products for insert
    to authenticated
    with check (
        seller_id = (select auth.uid())
        and status = 'pending'
        and contact_consent_at is not null
    );

drop policy if exists "Farmers update their own listings" on public.products;
create policy "Farmers update their own listings"
    on public.products for update
    to authenticated
    using (seller_id = (select auth.uid()))
    with check (seller_id = (select auth.uid()));

drop policy if exists "Farmers delete their own listings" on public.products;
create policy "Farmers delete their own listings"
    on public.products for delete
    to authenticated
    using (seller_id = (select auth.uid()));

-- Sellers cannot approve their own listings by changing the status field.
create or replace function public.prevent_seller_status_changes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if auth.uid() is not null and new.status is distinct from old.status then
        raise exception 'Listing status can only be changed by a moderator.';
    end if;
    return new;
end;
$$;

revoke all on function public.prevent_seller_status_changes() from public;

drop trigger if exists lock_product_moderation_status on public.products;
create trigger lock_product_moderation_status
    before update on public.products
    for each row execute function public.prevent_seller_status_changes();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'product-images',
    'product-images',
    true,
    921600,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Read public product images" on storage.objects;
create policy "Read public product images"
    on storage.objects for select
    to anon, authenticated
    using (bucket_id = 'product-images');

drop policy if exists "Farmers upload to their own image folder" on storage.objects;
create policy "Farmers upload to their own image folder"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'product-images'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

drop policy if exists "Farmers update their own product images" on storage.objects;
create policy "Farmers update their own product images"
    on storage.objects for update
    to authenticated
    using (
        bucket_id = 'product-images'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    )
    with check (
        bucket_id = 'product-images'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

drop policy if exists "Farmers delete their own product images" on storage.objects;
create policy "Farmers delete their own product images"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'product-images'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );

-- Enable live listing refreshes for connected browsers.
do $$
begin
    alter publication supabase_realtime add table public.products;
exception
    when duplicate_object then null;
end;
$$;

do $$
begin
    alter publication supabase_realtime add table public.orders;
exception
    when duplicate_object then null;
end;
$$;

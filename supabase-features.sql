-- =============================================================================
-- AEY Prime Escapes - Missing Schema, Indexes, RLS Policies & Private Storage
-- Reuses existing tables: profiles, agents, properties, lots, viewings,
-- reservations, payments, receipts, computations.
-- =============================================================================

-- 1. Profiles: add role ('customer' | 'agent')
alter table public.profiles
  add column if not exists role text not null default 'customer'
  check (role in ('customer', 'agent'));

-- Helper: check if current authenticated user is an agent (by profile role or agents email)
create or replace function public.is_agent()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'agent'
        or exists (
          select 1 from public.agents a where lower(a.email) = lower(p.email)
        )
      )
  );
$$;

-- 2. Viewings: extend enum + add viewing_type, suggested slot & agent note; prevent double-booking
alter type public.viewing_status add value if not exists 'Pending';
alter type public.viewing_status add value if not exists 'Approved';
alter type public.viewing_status add value if not exists 'Declined';
alter type public.viewing_status add value if not exists 'Reschedule Suggested';

alter table public.viewings
  add column if not exists viewing_type text not null default 'site_visit'
  check (viewing_type in ('site_visit', 'online_meeting'));

alter table public.viewings
  add column if not exists suggested_date date,
  add column if not exists suggested_time_slot text,
  add column if not exists agent_note text;

create unique index if not exists viewings_no_double_booking_idx
  on public.viewings (agent_id, viewing_date, time_slot)
  where status not in ('Cancelled', 'Completed');

-- 3. Reservations: private valid-ID path + one active reservation per property
alter table public.reservations
  add column if not exists id_file_path text;

create unique index if not exists reservations_one_active_per_property_idx
  on public.reservations (property_id)
  where status in ('Pending Payment', 'For Review', 'Active');

-- 4. Payments: rejection_reason for agent verification feedback
alter table public.payments
  add column if not exists rejection_reason text;

-- 5. Configurable Computation Settings (rates, fees, discounts & terms)
create table if not exists public.computation_settings (
  id text primary key default 'default',
  label text not null default 'Sample Standard Rates (Configurable)',
  reservation_fee numeric not null default 50000,
  reservation_hold_hours integer not null default 48,
  default_down_pct numeric not null default 20,
  interest_rate_pct numeric not null default 6.5,
  cash_discount_pct numeric not null default 8.0,
  promo_discount_pct numeric not null default 0,
  tax_and_fees_pct numeric not null default 3.5,
  installment_terms_years integer[] not null default '{5,10,15,20,25}',
  bank_transfer_instructions text not null default 'BDO Account: 0012-3456-7890 (AEY Prime Escapes Realty Corp.) | BPI: 1234-5678-90',
  ewallet_instructions text not null default 'GCash / Maya: 0970-876-9224 (AEY Prime Escapes)',
  updated_at timestamptz not null default now()
);

insert into public.computation_settings (id)
values ('default')
on conflict (id) do nothing;

-- 6. Real-time Q&A Conversations & Messages
create table if not exists public.chat_conversations (
  id text primary key,
  property_id text not null,
  property_title text not null default '',
  agent_id text not null,
  customer_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null default '',
  customer_email text not null default '',
  status text not null default 'Open' check (status in ('Open', 'Answered', 'Closed')),
  customer_unread integer not null default 0,
  agent_unread integer not null default 0,
  last_message text not null default '',
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_customer_idx
  on public.chat_conversations (customer_id, last_message_at desc);

create index if not exists chat_conversations_agent_idx
  on public.chat_conversations (agent_id, last_message_at desc);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id text not null references public.chat_conversations(id) on delete cascade,
  property_id text not null,
  agent_id text not null,
  sender_id uuid references auth.users(id) on delete set null,
  sender_role text not null check (sender_role in ('user', 'agent')),
  message text not null check (char_length(trim(message)) > 0),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_conversation_created_idx
  on public.chat_messages (conversation_id, created_at);

alter table public.chat_messages replica identity full;
alter table public.chat_conversations replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages'
  ) then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_conversations'
  ) then
    alter publication supabase_realtime add table public.chat_conversations;
  end if;
end $$;

-- 7. Enable Row Level Security across all tables
alter table public.profiles enable row level security;
alter table public.viewings enable row level security;
alter table public.reservations enable row level security;
alter table public.payments enable row level security;
alter table public.receipts enable row level security;
alter table public.computations enable row level security;
alter table public.computation_settings enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

-- Computation settings: readable by authenticated users, editable by agents
drop policy if exists "Authenticated can read computation settings" on public.computation_settings;
create policy "Authenticated can read computation settings"
  on public.computation_settings for select
  to authenticated, anon
  using (true);

drop policy if exists "Agents can update computation settings" on public.computation_settings;
create policy "Agents can update computation settings"
  on public.computation_settings for update
  to authenticated
  using (public.is_agent())
  with check (public.is_agent());

-- Viewings RLS
drop policy if exists "Customers read own viewings or agents read all" on public.viewings;
create policy "Customers read own viewings or agents read all"
  on public.viewings for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_agent());

drop policy if exists "Customers insert own viewings" on public.viewings;
create policy "Customers insert own viewings"
  on public.viewings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Agents update viewings" on public.viewings;
create policy "Agents update viewings"
  on public.viewings for update
  to authenticated
  using (public.is_agent())
  with check (public.is_agent());

-- Reservations RLS
drop policy if exists "Customers read own reservations or agents read all" on public.reservations;
create policy "Customers read own reservations or agents read all"
  on public.reservations for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_agent());

drop policy if exists "Customers insert own reservations" on public.reservations;
create policy "Customers insert own reservations"
  on public.reservations for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Owners or agents update reservations" on public.reservations;
create policy "Owners or agents update reservations"
  on public.reservations for update
  to authenticated
  using ((select auth.uid()) = user_id or public.is_agent())
  with check ((select auth.uid()) = user_id or public.is_agent());

-- Payments RLS
drop policy if exists "Customers read own payments or agents read all" on public.payments;
create policy "Customers read own payments or agents read all"
  on public.payments for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_agent());

drop policy if exists "Customers insert own payments" on public.payments;
create policy "Customers insert own payments"
  on public.payments for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Agents update payments" on public.payments;
create policy "Agents update payments"
  on public.payments for update
  to authenticated
  using (public.is_agent())
  with check (public.is_agent());

-- Receipts RLS
drop policy if exists "Customers read own receipts or agents read all" on public.receipts;
create policy "Customers read own receipts or agents read all"
  on public.receipts for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_agent());

-- Chat conversations RLS (customers see only their own; agents see all)
drop policy if exists "Customers read own conversations or agents read all" on public.chat_conversations;
create policy "Customers read own conversations or agents read all"
  on public.chat_conversations for select
  to authenticated
  using ((select auth.uid()) = customer_id or public.is_agent());

drop policy if exists "Customers create own conversations" on public.chat_conversations;
create policy "Customers create own conversations"
  on public.chat_conversations for insert
  to authenticated
  with check ((select auth.uid()) = customer_id);

drop policy if exists "Participants update conversations" on public.chat_conversations;
create policy "Participants update conversations"
  on public.chat_conversations for update
  to authenticated
  using ((select auth.uid()) = customer_id or public.is_agent())
  with check ((select auth.uid()) = customer_id or public.is_agent());

-- Chat messages RLS
drop policy if exists "Participants read conversation messages" on public.chat_messages;
create policy "Participants read conversation messages"
  on public.chat_messages for select
  to authenticated
  using (
    exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id
        and (c.customer_id = (select auth.uid()) or public.is_agent())
    )
  );

drop policy if exists "Participants send messages" on public.chat_messages;
create policy "Participants send messages"
  on public.chat_messages for insert
  to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id
        and (
          (sender_role = 'user' and c.customer_id = (select auth.uid()))
          or (sender_role = 'agent' and public.is_agent())
        )
    )
  );

-- 8. Private Storage Buckets for Valid IDs & Payment Proofs
insert into storage.buckets (id, name, public)
values ('valid-ids', 'valid-ids', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

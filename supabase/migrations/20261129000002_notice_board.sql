-- Notice Board: school-scoped news, announcements and events with audience targeting.
--
-- This is deliberately separate from academic_events. The Events tab is a notice
-- category, not a second writer to the academic calendar. Drafts and archived
-- notices are visible only to administrators; published notices are exposed by
-- RLS to the intended audience, with publication dates honoured at read time.

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.role_permissions (role, permission)
values
  ('school_administrator', 'notice.read'),
  ('school_administrator', 'notice.manage'),
  ('teacher', 'notice.read')
on conflict (role, permission) do nothing;

-- ---------------------------------------------------------------------------
-- notices
-- ---------------------------------------------------------------------------

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  category text not null
    check (category in ('news', 'announcement', 'event')),
  title text not null check (length(btrim(title)) between 1 and 160),
  description text not null check (length(btrim(description)) between 1 and 5000),
  attachment_url text,
  attachment_name text check (length(attachment_name) <= 200),
  attachment_content_type text check (
    attachment_content_type is null
    or attachment_content_type in (
      'image/png', 'image/jpeg', 'image/webp', 'application/pdf'
    )
  ),
  published_on date not null default current_date,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'archived')),
  audience text not null
    check (audience in ('everyone', 'teachers', 'students', 'classes')),
  starts_on date,
  ends_on date,
  venue text check (venue is null or length(btrim(venue)) <= 160),
  rsvp_required boolean not null default false,
  priority text not null default 'normal'
    check (priority in ('normal', 'important', 'urgent')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notices_id_school_key unique (id, school_id),
  constraint notices_period_check check (
    starts_on is null or ends_on is null or ends_on >= starts_on
  ),
  -- News is informative only: no event fields, RSVP or priority escalation.
  constraint notices_news_fields_check check (
    category <> 'news'
    or (
      starts_on is null
      and ends_on is null
      and venue is null
      and rsvp_required = false
      and priority = 'normal'
    )
  ),
  -- Announcements may have dates and a venue, but never RSVP.
  constraint notices_announcement_fields_check check (
    category <> 'announcement' or rsvp_required = false
  ),
  -- Events are organised activities: dates and venue are required.
  constraint notices_event_fields_check check (
    category <> 'event'
    or (
      starts_on is not null
      and ends_on is not null
      and venue is not null
      and btrim(venue) <> ''
    )
  )
);

comment on table public.notices is
  'Notice Board items. Audience visibility and publication status are enforced by RLS.';

-- ---------------------------------------------------------------------------
-- notice_audience_classes
-- ---------------------------------------------------------------------------

create table if not exists public.notice_audience_classes (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null,
  school_id uuid not null references public.schools (id) on delete restrict,
  class_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notice_audience_classes_notice_school_fkey
    foreign key (notice_id, school_id)
    references public.notices (id, school_id) on delete cascade,
  constraint notice_audience_classes_class_school_fkey
    foreign key (class_id, school_id)
    references public.classes (id, school_id) on delete restrict,
  constraint notice_audience_classes_notice_class_key unique (notice_id, class_id),
  constraint notice_audience_classes_id_school_key unique (id, school_id)
);

comment on table public.notice_audience_classes is
  'Selected-class audience rows for a Notice Board item.';

-- ---------------------------------------------------------------------------
-- Audience visibility helper
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER so the visibility test can read audience rows without
-- granting students direct select access to them. The function accepts only a
-- notice id and always derives identity from auth.uid(); it never accepts a
-- school or learner id from the caller.
create or replace function public.can_read_notice(target_notice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.notices n
    where n.id = target_notice_id
      and n.status = 'published'
      and n.published_on <= current_date
      and (
        -- Administrators already see every row through their own policy; this
        -- branch keeps the helper correct if it is called directly.
        public.has_school_permission(n.school_id, 'notice.manage')
        or (
          -- "Everyone" still means everyone in this notice's school, not every
          -- authenticated user in the platform.
          n.audience = 'everyone'
          and (
            exists (
              select 1
              from public.school_members m
              where m.school_id = n.school_id
                and m.user_id = (select auth.uid())
                and m.status = 'active'
            )
            or exists (
              select 1
              from public.learners l
              where l.school_id = n.school_id
                and l.auth_user_id = (select auth.uid())
                and l.status = 'active'
                and l.portal_access_state = 'active'
            )
          )
        )
        or (
          n.audience = 'teachers'
          and public.has_school_permission(n.school_id, 'notice.read')
        )
        or (
          n.audience = 'students'
          and exists (
            select 1
            from public.learners l
            where l.school_id = n.school_id
              and l.auth_user_id = (select auth.uid())
              and l.status = 'active'
              and l.portal_access_state = 'active'
          )
        )
        or (
          n.audience = 'classes'
          and (
            -- A teacher sees a selected-class notice only for classes they are
            -- actively assigned to.
            (
              public.has_school_permission(n.school_id, 'notice.read')
              and exists (
                select 1
                from public.school_members m
                join public.staff_assignments a
                  on a.membership_id = m.id
                 and a.school_id = m.school_id
                join public.notice_audience_classes c
                  on c.notice_id = n.id
                 and c.class_id = a.class_id
                 and c.school_id = n.school_id
                where m.school_id = n.school_id
                  and m.user_id = (select auth.uid())
                  and m.status = 'active'
              )
            )
            -- A student sees it only through their current class placement.
            or exists (
              select 1
              from public.learners l
              join public.learner_class_placements p
                on p.learner_id = l.id
               and p.school_id = l.school_id
               and p.ended_at is null
              join public.notice_audience_classes c
                on c.notice_id = n.id
               and c.class_id = p.class_id
               and c.school_id = n.school_id
              where l.school_id = n.school_id
                and l.auth_user_id = (select auth.uid())
                and l.status = 'active'
                and l.portal_access_state = 'active'
            )
          )
        )
      )
  );
$$;

revoke all on function public.can_read_notice(uuid) from public;
grant execute on function public.can_read_notice(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.notices enable row level security;
alter table public.notice_audience_classes enable row level security;

-- Administrators manage all statuses; every other reader sees only notices the
-- audience helper explicitly allows.
create policy notices_select_permitted
  on public.notices for select to authenticated
  using (
    public.has_school_permission(school_id, 'notice.manage')
    or public.can_read_notice(id)
  );

create policy notices_insert_managers
  on public.notices for insert to authenticated
  with check (public.has_school_permission(school_id, 'notice.manage'));

create policy notices_update_managers
  on public.notices for update to authenticated
  using (public.has_school_permission(school_id, 'notice.manage'))
  with check (public.has_school_permission(school_id, 'notice.manage'));

create policy notices_delete_managers
  on public.notices for delete to authenticated
  using (public.has_school_permission(school_id, 'notice.manage'));

-- Audience rows are read directly only by administrators. can_read_notice uses
-- SECURITY DEFINER for reader-side checks, so no reader policy is needed here.
create policy notice_audience_classes_select_managers
  on public.notice_audience_classes for select to authenticated
  using (public.has_school_permission(school_id, 'notice.manage'));

create policy notice_audience_classes_insert_managers
  on public.notice_audience_classes for insert to authenticated
  with check (public.has_school_permission(school_id, 'notice.manage'));

create policy notice_audience_classes_update_managers
  on public.notice_audience_classes for update to authenticated
  using (public.has_school_permission(school_id, 'notice.manage'))
  with check (public.has_school_permission(school_id, 'notice.manage'));

create policy notice_audience_classes_delete_managers
  on public.notice_audience_classes for delete to authenticated
  using (public.has_school_permission(school_id, 'notice.manage'));

create trigger notices_set_updated_at
  before update on public.notices
  for each row execute function public.set_updated_at();

create trigger notices_audit
  after insert or update or delete on public.notices
  for each row execute function public.audit_row_change();

create trigger notice_audience_classes_set_updated_at
  before update on public.notice_audience_classes
  for each row execute function public.set_updated_at();

create trigger notice_audience_classes_audit
  after insert or update or delete on public.notice_audience_classes
  for each row execute function public.audit_row_change();

revoke all on public.notices from anon;
revoke all on public.notices from public;
revoke all on public.notice_audience_classes from anon;
revoke all on public.notice_audience_classes from public;
grant select, insert, update, delete on public.notices to authenticated;
grant select, insert, update, delete on public.notice_audience_classes to authenticated;
grant select, insert, update, delete on public.notices to service_role;
grant select, insert, update, delete on public.notice_audience_classes to service_role;

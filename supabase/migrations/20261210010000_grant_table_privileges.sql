-- Grant explicit table privileges for authenticated (governed by RLS) and service_role
begin;

grant usage on schema public to authenticated, service_role;

grant select, insert, update on public.transactions to authenticated;
grant select, insert, delete on public.attachments to authenticated;
grant select on public.audit_events to authenticated;
grant select, insert, update on public.app_settings to authenticated;

grant select, insert, update on public.transactions to service_role;
grant select, insert, delete on public.attachments to service_role;
grant select, insert on public.audit_events to service_role;
grant select, insert, update on public.app_settings to service_role;

commit;

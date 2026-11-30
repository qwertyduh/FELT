-- P70: no client reads profiles. The "select for signed-in users" policy let any guest list every
-- username; the web app asks the server (service role), which is not affected by this.
drop policy "profiles are readable by signed-in users" on public.profiles;
revoke all on table public.profiles from anon, authenticated;
grant select, insert on table public.profiles to service_role;

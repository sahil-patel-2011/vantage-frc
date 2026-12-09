-- A desktop authorization cannot reuse the same authenticator time step.
ALTER TABLE public.user_mfa_enrollments ADD COLUMN desktop_approval_step bigint;
ALTER TABLE public.desktop_link_requests ADD COLUMN browser_auth_method text CHECK(browser_auth_method IN ('password','google','email_otp'));

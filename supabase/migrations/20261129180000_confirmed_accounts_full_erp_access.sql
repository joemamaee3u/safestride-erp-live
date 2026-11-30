-- Grant every email-confirmed Supabase account full ERP staff access.
-- Open account creation and admin-level access are intentional for this class demo.
CREATE OR REPLACE FUNCTION private.assign_confirmed_account_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NULL OR NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = NEW.id;
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'admin'::public.app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.assign_confirmed_account_admin() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS erp_assign_confirmed_account_admin_after_signup ON auth.users;
CREATE TRIGGER erp_assign_confirmed_account_admin_after_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.assign_confirmed_account_admin();

DROP TRIGGER IF EXISTS erp_assign_confirmed_account_admin_after_confirmation ON auth.users;
CREATE TRIGGER erp_assign_confirmed_account_admin_after_confirmation
  AFTER UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW
  WHEN (NEW.email_confirmed_at IS NOT NULL)
  EXECUTE FUNCTION private.assign_confirmed_account_admin();

-- Backfill every existing email-confirmed account to the same full-access role.
DELETE FROM public.user_roles AS roles
USING auth.users AS users
WHERE roles.user_id = users.id
  AND users.email IS NOT NULL
  AND users.email_confirmed_at IS NOT NULL;

INSERT INTO public.user_roles (user_id, role)
SELECT users.id, 'admin'::public.app_role
FROM auth.users AS users
WHERE users.email IS NOT NULL
  AND users.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id, role) DO NOTHING;

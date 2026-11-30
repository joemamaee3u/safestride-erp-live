-- Automatically grant admin ERP access only to individually allowlisted,
-- email-confirmed accounts. Keep the allowlist in the private schema.
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS private.erp_staff_email_allowlist (
  email text PRIMARY KEY CHECK (email = lower(btrim(email))),
  role public.app_role NOT NULL DEFAULT 'admin',
  added_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE private.erp_staff_email_allowlist FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.assign_allowlisted_staff_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role public.app_role;
BEGIN
  IF NEW.email IS NULL OR NEW.email_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT allowlist.role
    INTO v_role
    FROM private.erp_staff_email_allowlist AS allowlist
    WHERE allowlist.email = lower(btrim(NEW.email));

  IF v_role IS NULL THEN
    RETURN NEW;
  END IF;

  DELETE FROM public.user_roles WHERE user_id = NEW.id;
  INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, v_role)
    ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.assign_allowlisted_staff_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS erp_assign_allowlisted_staff_after_signup ON auth.users;
CREATE TRIGGER erp_assign_allowlisted_staff_after_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.assign_allowlisted_staff_role();

DROP TRIGGER IF EXISTS erp_assign_allowlisted_staff_after_confirmation ON auth.users;
CREATE TRIGGER erp_assign_allowlisted_staff_after_confirmation
  AFTER UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.assign_allowlisted_staff_role();

-- Backfill allowlisted accounts that were already confirmed before this migration.
DELETE FROM public.user_roles AS roles
USING auth.users AS users
JOIN private.erp_staff_email_allowlist AS allowlist
  ON allowlist.email = lower(btrim(users.email))
WHERE roles.user_id = users.id
  AND users.email_confirmed_at IS NOT NULL;

INSERT INTO public.user_roles (user_id, role)
SELECT users.id, allowlist.role
FROM auth.users AS users
JOIN private.erp_staff_email_allowlist AS allowlist
  ON allowlist.email = lower(btrim(users.email))
WHERE users.email_confirmed_at IS NOT NULL
ON CONFLICT (user_id, role) DO NOTHING;

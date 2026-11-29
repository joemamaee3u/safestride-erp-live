-- Let admins see confirmed accounts that have signed up but do not yet have an ERP role.
-- New accounts remain blocked from staff data and actions until an admin assigns a role.
CREATE OR REPLACE FUNCTION public.erp_list_staff()
RETURNS TABLE (user_id uuid, email text, role text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT u.id, u.email::text, staff_role.role::text, COALESCE(staff_role.created_at, u.created_at)
    FROM auth.users u
    LEFT JOIN LATERAL (
      SELECT r.role, r.created_at
      FROM public.user_roles r
      WHERE r.user_id = u.id
      ORDER BY CASE r.role WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END
      LIMIT 1
    ) AS staff_role ON true
    WHERE u.email IS NOT NULL
      AND u.email_confirmed_at IS NOT NULL
    ORDER BY COALESCE(staff_role.created_at, u.created_at), u.email;
END;
$$;

-- 1. Create a helper function to get the role of the current user
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS TEXT AS $$
BEGIN
  RETURN (
    SELECT role
    FROM public.profiles
    WHERE id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Add admin policies for the 'courts' table
-- This policy grants full access to users with the 'admin' role.
CREATE POLICY "Allow admins full access to courts"
  ON public.courts
  FOR ALL
  USING (get_user_role() = 'admin')
  WITH CHECK (get_user_role() = 'admin');

-- 3. Add admin policies for the 'court_availability' table
-- This policy grants full access to users with the 'admin' role.
CREATE POLICY "Allow admins full access to court_availability"
  ON public.court_availability
  FOR ALL
  USING (get_user_role() = 'admin')
  WITH CHECK (get_user_role() = 'admin');

-- 4. Add admin policies for the 'profiles' table
-- This policy grants full access to users with the 'admin' role.
-- It works alongside the existing policies that let users manage their own profiles.
CREATE POLICY "Allow admins full access to profiles"
  ON public.profiles
  FOR ALL
  USING (get_user_role() = 'admin')
  WITH CHECK (get_user_role() = 'admin');

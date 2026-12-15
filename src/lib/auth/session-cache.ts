import { cache } from "react";
import { auth } from "@/lib/auth/server";
import { syncFleetUser, type FleetUserRow } from "@/lib/db";

/**
 * Request-memoized session lookup so AdminLayout and child pages
 * never duplicate Neon Auth + public.users round-trips in the same render.
 */
export const getCachedSession = cache(async () => {
  const { data: session } = await auth.getSession();
  return session ?? null;
});

export const getCachedFleetUser = cache(async (): Promise<FleetUserRow | null> => {
  const session = await getCachedSession();
  if (!session?.user) return null;
  return syncFleetUser(session.user);
});

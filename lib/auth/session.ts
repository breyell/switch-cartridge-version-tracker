import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./server";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

/** Current signed-in user for RSC / server actions, or null. */
export async function getSession(): Promise<{ user: SessionUser } | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, email, name, emailVerified } = session.user;
  return { user: { id, email, name, emailVerified } };
}

/** Like getSession, but redirects to /login when signed out. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session.user;
}

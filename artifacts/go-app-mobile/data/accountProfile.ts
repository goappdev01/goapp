import { captureAuthIdentity, fetchWithAuth, getAuthApiBase, isAuthIdentityCurrent } from "@/lib/authSession";

export type AccountProfile = {
  userId: string;
  name: string | null;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
};

const text = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const confirmed = (value: unknown): boolean => typeof value === "string" && Number.isFinite(Date.parse(value));

/** Only the existing authenticated identity endpoint supplies account data. No device/demo fallback. */
export async function getAccountProfile(signal?: AbortSignal): Promise<AccountProfile | null> {
  const identity = await captureAuthIdentity();
  if (!identity) return null;
  const response = await fetchWithAuth(getAuthApiBase() + "/supabase/auth/me", { signal }, true, identity.userId);
  if (!response.ok) throw new Error("ACCOUNT_UNAVAILABLE");
  const payload = await response.json();
  if (!await isAuthIdentityCurrent(identity) || payload?.user?.id !== identity.userId
    || (payload.profile != null && payload.profile.id !== identity.userId)) throw new Error("ACCOUNT_CHANGED");
  const user = payload.user;
  return {
    userId: identity.userId,
    name: text(payload.profile?.full_name) ?? text(user.user_metadata?.full_name),
    email: text(user.email),
    emailVerified: confirmed(user.email_confirmed_at),
    // Auth's phone only. Registration metadata/profile phones are not verified contact identities.
    phone: text(user.phone),
    phoneVerified: confirmed(user.phone_confirmed_at),
  };
}

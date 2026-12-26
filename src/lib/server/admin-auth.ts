import { createClient } from "@/lib/supabase/server";
import {
  buildRecruiterUserInfo,
  type AuthMeResponse,
  type RecruiterUserInfo,
} from "@/lib/user-identity";

const SERVER_API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

export type ServerAdminAuthResult =
  | { status: "authenticated"; user: RecruiterUserInfo }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "fallback" };

/**
 * Verifies the current Supabase JWT against Django's authoritative `/auth/me/`
 * endpoint on the server so `/admin` can render the persistent shell immediately
 * without a client-side "Verifying recruiter access" loading screen.
 *
 * Security notes:
 * - Never trusts unverified session claims for role authorization; Django
 *   cryptographically validates the JWT and checks UserRole + session cutoff.
 * - Never serializes raw access tokens into client props.
 */
export async function getServerAdminUser(): Promise<ServerAdminAuthResult> {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token || !session.user) {
      return { status: "unauthenticated" };
    }

    const response = await fetch(`${SERVER_API_BASE_URL}/auth/me/`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${session.access_token}`,
        "X-Requested-With": "XMLHttpRequest",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });

    if (response.status === 401) {
      return { status: "unauthenticated" };
    }
    if (response.status === 403) {
      return { status: "forbidden" };
    }
    if (!response.ok) {
      return { status: "fallback" };
    }

    const meData = (await response.json()) as AuthMeResponse;
    const verifiedRole = meData?.user?.role?.toLowerCase();

    if (verifiedRole !== "recruiter" && verifiedRole !== "superadmin") {
      return { status: "forbidden" };
    }

    return {
      status: "authenticated",
      user: buildRecruiterUserInfo(session.user, meData.user, verifiedRole),
    };
  } catch {
    // Transient network or timeout errors fall back to the client fail-closed check.
    return { status: "fallback" };
  }
}

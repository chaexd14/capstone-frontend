export interface RecruiterUserInfo {
  id: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  name: string;
  role: string;
  company?: string;
}

export interface AuthMeUserPayload {
  role: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  name?: string;
  username?: string;
  supabase_id?: string;
  company_id?: number | null;
  company_name?: string | null;
}

export interface AuthMeResponse {
  user: AuthMeUserPayload;
}

interface SupabaseIdentityLike {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

const UUID_LIKE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function cleanNameValue(value: unknown, opaqueIds: Array<string | undefined>): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || UUID_LIKE_PATTERN.test(trimmed)) return "";
  if (opaqueIds.some((id) => id && id.trim().toLowerCase() === trimmed.toLowerCase())) {
    return "";
  }
  return trimmed;
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function nameFromEmail(email?: string): { firstName: string; lastName: string } {
  if (!email) return { firstName: "", lastName: "" };
  const local = email.split("@")[0]?.trim() || "";
  if (!local || UUID_LIKE_PATTERN.test(local)) return { firstName: "", lastName: "" };
  const tokens = local
    .split(/[._-]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^\d+$/.test(part));
  if (tokens.length === 0) return { firstName: "", lastName: "" };
  const formatted = tokens.map(
    (part) => part.charAt(0).toUpperCase() + part.slice(1)
  );
  if (formatted.length === 1) return { firstName: formatted[0], lastName: "" };
  return { firstName: formatted[0], lastName: formatted.slice(1).join(" ") };
}

export function buildRecruiterUserInfo(
  supabaseUser: SupabaseIdentityLike,
  meUser: AuthMeUserPayload,
  verifiedRole: string
): RecruiterUserInfo {
  const resolvedEmail = meUser.email || supabaseUser.email;
  const opaqueIds = [supabaseUser.id, meUser.username, meUser.supabase_id];
  const meta = (supabaseUser.user_metadata ?? {}) as Record<string, unknown>;

  const backendFirst = cleanNameValue(meUser.first_name, opaqueIds);
  const backendLast = cleanNameValue(meUser.last_name, opaqueIds);
  const metaFirst = cleanNameValue(meta.first_name, opaqueIds);
  const metaLast = cleanNameValue(meta.last_name, opaqueIds);
  const rawFullName =
    cleanNameValue(meUser.name, opaqueIds) ||
    cleanNameValue(meta.full_name, opaqueIds) ||
    cleanNameValue(meta.name, opaqueIds);

  let firstName = backendFirst;
  let lastName = backendLast;

  if (!firstName && !lastName) {
    firstName = metaFirst;
    lastName = metaLast;
  }
  if (!firstName && !lastName && rawFullName) {
    ({ firstName, lastName } = splitFullName(rawFullName));
  }
  if (!firstName && !lastName) {
    ({ firstName, lastName } = nameFromEmail(resolvedEmail));
  }
  if (!firstName && !lastName) {
    if (verifiedRole === "superadmin") {
      firstName = "Platform";
      lastName = "Admin";
    } else {
      firstName = "Recruiter";
      lastName = "";
    }
  }

  const resolvedFullName = [firstName, lastName].filter(Boolean).join(" ");

  return {
    id: supabaseUser.id,
    email: resolvedEmail,
    firstName,
    lastName,
    name: resolvedFullName,
    role: verifiedRole,
    company:
      cleanNameValue(meUser.company_name, opaqueIds) ||
      cleanNameValue(meta.company, opaqueIds) ||
      "TalentMatch Recruiting",
  };
}

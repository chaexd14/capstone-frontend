export function getSafeRedirectUrl(next: string | null, fallback: string): string {
  if (!next?.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  const origin = "https://talentmatch.invalid";
  try {
    const url = new URL(next, origin);
    if (url.origin === origin && !url.pathname.startsWith("//")) {
      return `${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function appendWelcomeParam(destination: string): string {
  const origin = "https://talentmatch.invalid";
  try {
    const url = new URL(destination, origin);
    if (url.origin !== origin || url.pathname !== "/careers") {
      return destination;
    }
    if (url.searchParams.has("jobId")) {
      return destination;
    }
    url.searchParams.set("welcome", "1");
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return destination;
  }
}

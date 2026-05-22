export async function onRequest(context) {
  const { request, env } = context;

  const basicUser = env.BASIC_USER || "admin";
  const basicPass = env.BASIC_PASS;

  if (!basicPass) {
    return new Response(
      "Configuration Error: Please set BASIC_PASS in the Cloudflare Pages environment.",
      { status: 500 },
    );
  }

  const authHeader = request.headers.get("Authorization");

  if (authHeader) {
    const [scheme, encoded] = authHeader.split(" ");
    if (scheme === "Basic" && encoded) {
      try {
        const decoded = atob(encoded);
        const [username, password] = decoded.split(":");
        if (username === basicUser && password === basicPass) {
          return context.next();
        }
      } catch (_error) {
        // Invalid base64 or malformed auth value falls through to 401.
      }
    }
  }

  return new Response("Authentication Required", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="StudyVault Dashboard"',
      "Cache-Control": "no-store",
    },
  });
}

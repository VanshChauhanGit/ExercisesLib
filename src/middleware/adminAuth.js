export default function requireAdmin(req, res, next) {
  const configuredKey = process.env.ADMIN_API_KEY;

  if (!configuredKey) {
    return res.status(403).json({
      message:
        "Write endpoints are disabled. Set ADMIN_API_KEY in environment variables to enable POST/PUT/DELETE.",
    });
  }

  const headerKey = req.get("x-api-key");
  const authHeader = req.get("authorization") || "";
  const bearerKey = authHeader.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (headerKey === configuredKey || bearerKey === configuredKey) {
    return next();
  }

  return res.status(401).json({
    message: "Unauthorized: valid x-api-key or Bearer token required.",
  });
}

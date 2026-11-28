const UPSTREAM_URL = "https://api.anthropic.com/v1/messages";

module.exports = async function handler(req, res) {
  const region = process.env.VERCEL_REGION || "unknown";

  if (req.method === "GET") {
    return res.status(200).json({
      service: "kinshield-anthropic-us-proxy",
      status: "ok",
      region,
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const proxySecret = (process.env.PROXY_SECRET || "").trim();
  if (proxySecret) {
    const cfAuth = (req.headers["cf-aig-authorization"] || "").trim();
    const directSecret = (req.headers["x-proxy-secret"] || "").trim();
    if (cfAuth !== `Bearer ${proxySecret}` && directSecret !== proxySecret) {
      return res.status(401).json({ error: "Unauthorized proxy request" });
    }
  }

  const apiKey = req.headers["x-api-key"];
  if (!apiKey || typeof apiKey !== "string") {
    return res.status(401).json({ error: "Missing x-api-key header" });
  }

  const headers = {
    "x-api-key": apiKey,
    "anthropic-version": req.headers["anthropic-version"] || "2023-06-01",
    "content-type": "application/json",
  };
  if (req.headers["anthropic-beta"]) {
    headers["anthropic-beta"] = req.headers["anthropic-beta"];
  }

  const body =
    typeof req.body === "string"
      ? req.body
      : Buffer.isBuffer(req.body)
        ? req.body
        : req.body !== undefined
          ? JSON.stringify(req.body)
          : "";

  try {
    const upstream = await fetch(UPSTREAM_URL, {
      method: "POST",
      headers,
      body,
    });

    const text = await upstream.text();
    const upstreamType = upstream.headers.get("content-type") || "application/json";
    const upstreamRay = upstream.headers.get("cf-ray");

    res.setHeader("content-type", upstreamType);
    res.setHeader("x-proxy-region", region);
    if (upstreamRay) {
      res.setHeader("x-upstream-cf-ray", upstreamRay);
    }
    return res.status(upstream.status).send(text);
  } catch (err) {
    return res.status(502).json({
      error: "Upstream Anthropic request failed",
      detail: err instanceof Error ? err.message : String(err),
      region,
    });
  }
};

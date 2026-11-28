const UPSTREAM_BASE = "https://generativelanguage.googleapis.com/v1beta/openai";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Goog-Api-Key",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // 直接访问根域名时返回运行状态，方便检查连通性
    if (url.pathname === "/" || url.pathname === "") {
      return new Response("Gemini OpenAI-compatible transparent proxy is running.", {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    // 将 /v1/chat/completions 等路径直接映射到 Google 官方 /v1beta/openai/
    const targetPath = url.pathname.replace(/^\/v1(?=\/|$)/, "");
    const targetUrl = `${UPSTREAM_BASE}${targetPath}${url.search}`;

    // 仅透传必要请求头，丢弃客户端 IP 与边缘节点头
    const headers = new Headers();
    for (const key of ["authorization", "content-type", "accept", "x-goog-api-key"]) {
      const val = request.headers.get(key);
      if (val) headers.set(key, val);
    }

    const hasBody = !["GET", "HEAD"].includes(request.method);
    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: "follow",
    });

    const resHeaders = new Headers(CORS_HEADERS);
    const contentType = upstreamRes.headers.get("content-type");
    if (contentType) resHeaders.set("Content-Type", contentType);
    resHeaders.set("Cache-Control", "no-cache, no-transform");

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: resHeaders,
    });
  },
};

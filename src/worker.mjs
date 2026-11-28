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

    if (url.pathname === "/" || url.pathname === "") {
      return new Response("Gemini OpenAI-compatible transparent proxy is running.", {
        status: 200,
        headers: CORS_HEADERS,
      });
    }

    const targetPath = url.pathname.replace(/^\/v1(?=\/|$)/, "");
    const targetUrl = `${UPSTREAM_BASE}${targetPath}${url.search}`;

    const headers = new Headers();
    for (const key of ["authorization", "content-type", "accept", "x-goog-api-key"]) {
      const val = request.headers.get(key);
      if (val) headers.set(key, val);
    }

    const hasBody = !["GET", "HEAD"].includes(request.method);
    let forwardBody = hasBody ? request.body : undefined;

    if (request.method === "POST" && targetPath.includes("/chat/completions")) {
      const rawText = await request.text();
      try {
        const json = JSON.parse(rawText);

        // 1. 补齐缺失的 thought_signature，避免多轮工具调用报 400
        if (Array.isArray(json.messages)) {
          for (const msg of json.messages) {
            if (msg.role === "assistant" && Array.isArray(msg.tool_calls)) {
              for (const tc of msg.tool_calls) {
                if (!tc.extra_content?.google?.thought_signature) {
                  tc.extra_content = {
                    ...tc.extra_content,
                    google: {
                      ...tc.extra_content?.google,
                      thought_signature: "skip_thought_signature_validator",
                    },
                  };
                }
              }
            }
          }
        }

        // 2. 限制单次最大输出 Token（可根据需要修改数值）
        const MAX_OUTPUT_TOKENS = 4096;
        if (!json.max_tokens || json.max_tokens > MAX_OUTPUT_TOKENS) {
          json.max_tokens = MAX_OUTPUT_TOKENS;
        }

        forwardBody = JSON.stringify(json);
      } catch {
        forwardBody = rawText;
      }
    }

    const upstreamRes = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: forwardBody,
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

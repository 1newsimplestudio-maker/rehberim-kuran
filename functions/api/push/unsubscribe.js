import { sha256Hex } from "./_webpush.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.PUSH_KV) {
    return json({ ok: false, error: "PUSH_KV binding missing" }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ ok: false, error: "Invalid JSON" }, 400);
  }

  const endpoint = body && typeof body.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) {
    return json({ ok: false, error: "Missing endpoint" }, 400);
  }

  const hash = await sha256Hex(endpoint);
  await env.PUSH_KV.delete(`sub:${hash}`);

  return json({ ok: true });
}

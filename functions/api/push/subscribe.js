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

  const sub = body && body.subscription ? body.subscription : body;
  if (
    !sub ||
    typeof sub.endpoint !== "string" ||
    !sub.endpoint.startsWith("https://") ||
    !sub.keys ||
    typeof sub.keys.p256dh !== "string" ||
    typeof sub.keys.auth !== "string"
  ) {
    return json({ ok: false, error: "Invalid push subscription" }, 400);
  }

  const hash = await sha256Hex(sub.endpoint);
  const kvKey = `sub:${hash}`;
  const now = new Date().toISOString();

  await env.PUSH_KV.put(
    kvKey,
    JSON.stringify({
      endpoint: sub.endpoint,
      keys: {
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth
      },
      updatedAt: now
    })
  );

  return json({ ok: true });
}

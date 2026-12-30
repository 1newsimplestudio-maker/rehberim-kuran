import { sendWebPush } from "./_webpush.js";
import { pickVerseForSlot } from "./_verses.js";
import { getReligiousDayNotificationForSlot } from "./_religious_days.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function handleSend({ request, env }) {
  if (!env.PUSH_KV || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK || !env.CRON_SECRET) {
    return json({ ok: false, error: "Server push configuration incomplete" }, 500);
  }

  const url = new URL(request.url);
  const providedSecret =
    request.headers.get("x-cron-secret") ||
    url.searchParams.get("secret") ||
    "";

  if (!timingSafeEqualStr(providedSecret, env.CRON_SECRET)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }

  const rawSlot = (url.searchParams.get("slot") || "morning").toLowerCase();
  const slot = rawSlot === "evening" ? "evening" : "morning";

  const religiousNotif = getReligiousDayNotificationForSlot(slot);
  let payload;
  let metaSummary;

  if (religiousNotif) {
    payload = {
      title: religiousNotif.title,
      body: religiousNotif.body,
      url: religiousNotif.url,
      tag: religiousNotif.tag
    };
    metaSummary = `Dinî Gün: ${religiousNotif.eventTitle} (${religiousNotif.eventDate})`;
  } else {
    const { title, verse } = pickVerseForSlot(slot);
    const bodyText = `“${verse.text}” (${verse.surahName}, ${verse.verseNumber})`;
    const targetUrl = `/?surah=${encodeURIComponent(verse.surahId)}&verse=${encodeURIComponent(verse.verseNumber)}`;

    payload = {
      title,
      body: bodyText,
      url: targetUrl,
      tag: `rehberim-kuran-${slot}`,
      surahId: verse.surahId,
      verseNumber: verse.verseNumber
    };
    metaSummary = `${verse.surahName}, ${verse.verseNumber}`;
  }

  // List all subscriptions from KV (paginated)
  const keys = [];
  let cursor = undefined;
  do {
    const page = await env.PUSH_KV.list({ prefix: "sub:", cursor });
    for (const k of page.keys) {
      keys.push(k.name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  let sent = 0;
  let removed = 0;
  let failed = 0;

  // Send in parallel batches of 20
  const BATCH_SIZE = 20;
  for (let i = 0; i < keys.length; i += BATCH_SIZE) {
    const batch = keys.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (keyName) => {
        try {
          const raw = await env.PUSH_KV.get(keyName);
          if (!raw) return;
          const sub = JSON.parse(raw);
          const result = await sendWebPush(sub, payload, env);
          if (result.ok) {
            sent++;
          } else if (result.status === 404 || result.status === 410) {
            await env.PUSH_KV.delete(keyName);
            removed++;
          } else {
            failed++;
          }
        } catch (e) {
          failed++;
        }
      })
    );
  }

  return json({
    ok: true,
    slot,
    type: religiousNotif ? "religious_day" : "daily_verse",
    total: keys.length,
    sent,
    removed,
    failed,
    verse: metaSummary
  });
}

export async function onRequestGet(ctx) {
  return handleSend(ctx);
}

export async function onRequestPost(ctx) {
  return handleSend(ctx);
}

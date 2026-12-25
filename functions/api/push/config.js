export async function onRequestGet({ env }) {
  return new Response(
    JSON.stringify({
      vapidPublicKey: env.VAPID_PUBLIC_KEY || ""
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    }
  );
}

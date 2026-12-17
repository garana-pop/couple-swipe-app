import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REQUEST_BODY_BYTES = 64 * 1024;
const RC_API_TIMEOUT_MS = 10_000;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}

function getAdminKey(): string {
  const secretKeysRaw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeysRaw) {
    try {
      const parsed = JSON.parse(secretKeysRaw) as Record<string, string>;
      if (parsed.default) return parsed.default;
    } catch {
      // Fallback below
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

// 長さによるタイミング漏洩を防ぐため、SHA-256 ダイジェスト長固定で定数時間比較
async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ab = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

interface RevenueCatEvent {
  id?: string;
  type?: string;
  environment?: string | null;
  event_timestamp_ms?: number | null;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  entitlement_ids?: string[] | null;
  entitlement_id?: string | null;
  product_id?: string | null;
  store?: string | null;
  expiration_at_ms?: number | null;
  cancel_reason?: string | null;
}

interface RcSubscriberPayload {
  subscriber?: {
    entitlements?: Record<
      string,
      {
        expires_date?: string | null;
        product_identifier?: string | null;
        grace_period_expires_date?: string | null;
      }
    >;
    subscriptions?: Record<
      string,
      {
        store?: string | null;
        is_sandbox?: boolean | null;
        expires_date?: string | null;
        unsubscribe_detected_at?: string | null;
        billing_issues_detected_at?: string | null;
        refunded_at?: string | null;
      }
    >;
  };
}

function extractUuids(values: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (typeof v === "string" && UUID_REGEX.test(v) && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

async function syncUserFromRevenueCatApi(
  admin: SupabaseClient,
  rcKey: string,
  userId: string,
  rejectSandbox: boolean
): Promise<{ ok: boolean; status: string }> {
  try {
    const res = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(userId)}`,
      {
        headers: {
          Authorization: `Bearer ${rcKey}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(RC_API_TIMEOUT_MS),
      }
    );
    if (!res.ok) {
      return { ok: false, status: "fetch_failed" };
    }

    const json = (await res.json()) as RcSubscriberPayload;
    const entitlements = json?.subscriber?.entitlements ?? {};
    const subscriptions = json?.subscriber?.subscriptions ?? {};
    const now = Date.now();

    const ent = entitlements.premium;
    if (ent) {
      const expMs = ent.expires_date ? Date.parse(ent.expires_date) : null;
      const validExpMs =
        ent.expires_date && (expMs === null || Number.isNaN(expMs)) ? -1 : expMs;
      const graceMs = ent.grace_period_expires_date
        ? Date.parse(ent.grace_period_expires_date)
        : null;
      const validGraceMs = graceMs !== null && !Number.isNaN(graceMs) ? graceMs : null;
      const effectiveExpMs =
        validGraceMs !== null && (validExpMs === null || validGraceMs > validExpMs)
          ? validGraceMs
          : validExpMs;

      const prodId = ent.product_identifier ?? null;
      const subMeta = prodId ? subscriptions[prodId] : undefined;
      const isRefunded = Boolean(subMeta?.refunded_at);
      const isRejectedSandbox = rejectSandbox && subMeta?.is_sandbox === true;

      if (!isRefunded && !isRejectedSandbox && (effectiveExpMs === null || effectiveExpMs > now)) {
        const inGrace = Boolean(subMeta?.billing_issues_detected_at);
        const willRenew = !subMeta?.unsubscribe_detected_at;
        const status = inGrace ? "grace_period" : "active";

        await admin.from("user_subscriptions").upsert(
          {
            user_id: userId,
            entitlement_id: "premium",
            product_id: prodId,
            store: subMeta?.store ?? "PLAY_STORE",
            status,
            expires_at:
              effectiveExpMs !== null
                ? new Date(effectiveExpMs).toISOString()
                : ent.expires_date ?? null,
            will_renew: willRenew,
            revenuecat_app_user_id: userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
        return { ok: true, status };
      }
    }

    // RevenueCat 上に有効な Entitlement が無い場合、RevenueCat 管理下の行のみ失効更新
    const { data: existing } = await admin
      .from("user_subscriptions")
      .select("user_id, revenuecat_app_user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (existing?.revenuecat_app_user_id) {
      await admin
        .from("user_subscriptions")
        .update({
          status: "expired",
          will_renew: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    }

    return { ok: true, status: "inactive" };
  } catch {
    return { ok: false, status: "error" };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const expectedKey = Deno.env.get("REVENUECAT_WEBHOOK_AUTH_KEY") ?? "";
  if (!expectedKey) {
    return jsonResponse({ error: "Webhook auth key not configured" }, 500);
  }

  const authHeader = (req.headers.get("Authorization") ?? "").trim();
  const providedKey = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader;
  if (!providedKey || !(await timingSafeEqual(providedKey, expectedKey))) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const adminKey = getAdminKey();
  if (!supabaseUrl || !adminKey) {
    return jsonResponse({ error: "Server configuration missing" }, 500);
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (!Number.isNaN(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
    return jsonResponse({ error: "Payload too large" }, 413);
  }

  let event: RevenueCatEvent;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > MAX_REQUEST_BODY_BYTES) {
      return jsonResponse({ error: "Payload too large" }, 413);
    }
    const payload = JSON.parse(rawBody) as { event?: RevenueCatEvent };
    event = payload?.event ?? {};
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const eventType = (event.type ?? "").toUpperCase();
  if (eventType === "TEST") {
    return jsonResponse({ ok: true, received: "TEST" });
  }

  // 本番公開時に REJECT_SANDBOX_WEBHOOKS=true を設定することで、SANDBOX テストレシートによる無料課金付与を遮断可能
  const rejectSandbox = (Deno.env.get("REJECT_SANDBOX_WEBHOOKS") ?? "").trim().toLowerCase() === "true";
  if (rejectSandbox && (event.environment ?? "").toUpperCase() === "SANDBOX") {
    return jsonResponse({ ok: true, ignored: "sandbox_rejected" });
  }

  const admin = createClient(supabaseUrl, adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 購入復元・機種変更時のユーザー間移行イベント（TRANSFER）を確実に同期
  if (eventType === "TRANSFER") {
    const fromIds = extractUuids(Array.isArray(event.transferred_from) ? event.transferred_from : []);
    const toIds = extractUuids(Array.isArray(event.transferred_to) ? event.transferred_to : []);
    const rcKey = (Deno.env.get("REVENUECAT_SECRET_API_KEY") ?? "").trim();

    if (rcKey && (fromIds.length > 0 || toIds.length > 0)) {
      const results: Record<string, string> = {};
      for (const uid of [...toIds, ...fromIds]) {
        const r = await syncUserFromRevenueCatApi(admin, rcKey, uid, rejectSandbox);
        results[uid] = r.status;
      }
      return jsonResponse({ ok: true, eventType, mode: "api_sync", results });
    }

    if (toIds.length > 0 && fromIds.length > 0) {
      const { data: prevSubs } = await admin
        .from("user_subscriptions")
        .select("*")
        .in("user_id", fromIds);

      const sourceSub = (prevSubs ?? []).find(
        (s) => s.status === "active" || s.status === "grace_period"
      );

      if (sourceSub) {
        await admin.from("user_subscriptions").upsert(
          {
            user_id: toIds[0],
            entitlement_id: sourceSub.entitlement_id ?? "premium",
            product_id: sourceSub.product_id ?? null,
            store: sourceSub.store ?? "PLAY_STORE",
            status: sourceSub.status,
            expires_at: sourceSub.expires_at ?? null,
            will_renew: Boolean(sourceSub.will_renew),
            revenuecat_app_user_id: toIds[0],
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
      }

      await admin
        .from("user_subscriptions")
        .update({
          status: "inactive",
          will_renew: false,
          updated_at: new Date().toISOString(),
        })
        .in("user_id", fromIds);

      return jsonResponse({ ok: true, eventType, mode: "db_transfer", to: toIds[0], from: fromIds });
    }

    return jsonResponse({ ok: true, ignored: "transfer_without_supabase_uuid" });
  }

  // Supabase auth.uid() 形式の UUID を優先的に抽出
  const candidates = extractUuids([
    event.app_user_id,
    event.original_app_user_id,
    ...(Array.isArray(event.aliases) ? event.aliases : []),
  ]);

  const userId = candidates[0];
  if (!userId) {
    return jsonResponse({ ok: true, ignored: "no_supabase_uuid" });
  }

  const expiresAt =
    typeof event.expiration_at_ms === "number"
      ? new Date(event.expiration_at_ms).toISOString()
      : null;
  const isStillInFuture = !expiresAt || new Date(expiresAt).getTime() > Date.now();

  let status: "active" | "grace_period" | "cancelled" | "expired" | "inactive" = "inactive";
  let willRenew = false;

  switch (eventType) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "PRODUCT_CHANGE":
    case "UNCANCELLATION":
    case "NON_RENEWING_PURCHASE":
    case "SUBSCRIPTION_EXTENDED":
    case "TEMPORARY_ENTITLEMENT_GRANT":
      status = "active";
      willRenew =
        eventType !== "NON_RENEWING_PURCHASE" &&
        eventType !== "TEMPORARY_ENTITLEMENT_GRANT";
      break;
    case "BILLING_ISSUE":
      status = "grace_period";
      willRenew = true;
      break;
    case "CANCELLATION":
      // 返金（CUSTOMER_SUPPORT）は即時失効、通常の自動更新オフは期限まで利用可能
      status =
        event.cancel_reason === "CUSTOMER_SUPPORT"
          ? "cancelled"
          : isStillInFuture
            ? "active"
            : "cancelled";
      willRenew = false;
      break;
    case "EXPIRATION":
    case "SUBSCRIPTION_PAUSED":
      status = "expired";
      willRenew = false;
      break;
    default:
      return jsonResponse({ ok: true, ignored: eventType });
  }

  // premium Entitlement を対象とするイベントのみ許可（空配列や別Entitlementによる誤付与を防止）
  const hasPremiumEntitlement =
    (Array.isArray(event.entitlement_ids) && event.entitlement_ids.includes("premium")) ||
    event.entitlement_id === "premium";

  if (!hasPremiumEntitlement) {
    return jsonResponse({ ok: true, ignored: "non_premium_entitlement", eventType });
  }

  const entitlementId = "premium";

  const eventTsMs =
    typeof event.event_timestamp_ms === "number" && Number.isFinite(event.event_timestamp_ms)
      ? Math.trunc(event.event_timestamp_ms)
      : null;

  // [HIGH-1] アトミック単調 Upsert RPC により並列 Webhook 到着時の TOCTOU 巻き戻りを完全防止
  const { data: monoRes, error: monoErr } = await admin.rpc(
    "upsert_user_subscription_monotonic",
    {
      p_user_id: userId,
      p_entitlement_id: entitlementId,
      p_product_id: event.product_id ?? null,
      p_store: event.store ?? "PLAY_STORE",
      p_status: status,
      p_expires_at: expiresAt,
      p_will_renew: willRenew,
      p_revenuecat_app_user_id: event.app_user_id ?? userId,
      p_event_timestamp_ms: eventTsMs,
    }
  );

  if (!monoErr && monoRes && typeof monoRes === "object") {
    const r = monoRes as { applied?: boolean; reason?: string };
    if (!r.applied) {
      return jsonResponse({ ok: true, ignored: r.reason ?? "skipped", userId, eventType });
    }
    return jsonResponse({ ok: true, userId, status, eventType });
  }

  // マイグレーション v2 適用前 DB との後方互換フォールバック
  if (eventTsMs !== null) {
    const existingRes = await admin
      .from("user_subscriptions")
      .select("last_event_timestamp_ms")
      .eq("user_id", userId)
      .maybeSingle();

    if (!existingRes.error && existingRes.data) {
      const prevTs = Number(existingRes.data.last_event_timestamp_ms ?? 0);
      if (prevTs > 0 && eventTsMs < prevTs) {
        return jsonResponse({ ok: true, ignored: "stale_event", userId, eventType });
      }
    }
  }

  const basePayload = {
    user_id: userId,
    entitlement_id: entitlementId,
    product_id: event.product_id ?? null,
    store: event.store ?? "PLAY_STORE",
    status,
    expires_at: expiresAt,
    will_renew: willRenew,
    revenuecat_app_user_id: event.app_user_id ?? userId,
    updated_at: new Date().toISOString(),
  };

  let { error } = await admin.from("user_subscriptions").upsert(
    eventTsMs !== null ? { ...basePayload, last_event_timestamp_ms: eventTsMs } : basePayload,
    { onConflict: "user_id" }
  );

  if (error && eventTsMs !== null && error.message?.includes("last_event_timestamp_ms")) {
    const fallbackRes = await admin
      .from("user_subscriptions")
      .upsert(basePayload, { onConflict: "user_id" });
    error = fallbackRes.error;
  }

  if (error) {
    if (error.code === "23503") {
      return jsonResponse({ ok: true, ignored: "unknown_user", userId, eventType });
    }
    console.error("[revenuecat-webhook] DB upsert failed:", error.code, error.message);
    return jsonResponse({ error: "Database upsert failed" }, 500);
  }

  return jsonResponse({ ok: true, userId, status, eventType });
});

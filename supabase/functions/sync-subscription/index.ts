import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_CORS_ORIGINS = ["https://garana-pop.github.io"];
const LOCALHOST_ORIGIN_REGEX = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/;

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function getAllowedCorsOrigins(): Set<string> {
  const raw = (Deno.env.get("ALLOWED_CORS_ORIGINS") ?? "").trim();
  const parsed = raw
    ? raw
        .split(",")
        .map(normalizeOrigin)
        .filter((o) => o.length > 0 && o !== "*")
    : [];
  return new Set(parsed.length > 0 ? parsed : DEFAULT_ALLOWED_CORS_ORIGINS);
}

function isOriginAllowed(origin: string): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return true;
  if (getAllowedCorsOrigins().has(normalized)) return true;
  if (
    Deno.env.get("ALLOW_LOCALHOST_CORS") === "true" &&
    LOCALHOST_ORIGIN_REGEX.test(normalized)
  ) {
    return true;
  }
  return false;
}

function buildCorsHeaders(origin: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const normalized = normalizeOrigin(origin);
  if (normalized && isOriginAllowed(normalized)) {
    headers["Access-Control-Allow-Origin"] = normalized;
  }
  return headers;
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const RENEWAL_GRACE_BUFFER_MS = 10 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_SYNCS_PER_WINDOW = 4; // 購入直後リトライ（2回）は許容しつつ悪意ある連打をブロック
const GLOBAL_MAX_SYNCS_PER_MINUTE = 120; // 匿名アカウント量産による RevenueCat API 枯渇 DoS 防止
const RC_API_TIMEOUT_MS = 10_000;

// Edge Isolate 内スライドウィンドウによる軽量レート制御（RevenueCat REST API 枯渇 DoS 防止）
const recentSyncHits = new Map<string, number[]>();

function isRateLimited(uid: string): boolean {
  const now = Date.now();
  const prev = (recentSyncHits.get(uid) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= MAX_SYNCS_PER_WINDOW) {
    recentSyncHits.set(uid, prev);
    return true;
  }
  prev.push(now);
  recentSyncHits.set(uid, prev);
  if (recentSyncHits.size > 5000) {
    for (const [key, list] of recentSyncHits.entries()) {
      const alive = list.filter((ts) => now - ts < RATE_WINDOW_MS);
      if (alive.length === 0) recentSyncHits.delete(key);
      else recentSyncHits.set(key, alive);
    }
  }
  return false;
}

function isDbRowActive(row: {
  status?: string | null;
  expires_at?: string | null;
  will_renew?: boolean | null;
} | null): boolean {
  if (!row) return false;
  if (row.status !== "active" && row.status !== "grace_period") return false;
  if (!row.expires_at) return true;
  const expMs = Date.parse(row.expires_at);
  if (Number.isNaN(expMs)) return true;
  const now = Date.now();
  return expMs > now || (Boolean(row.will_renew) && expMs + RENEWAL_GRACE_BUFFER_MS > now);
}

function makeJsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      ...SECURITY_HEADERS,
      "Content-Type": "application/json",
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

interface RcSubscriberResponse {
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

interface SingleUserSyncResult {
  ok: boolean;
  isPremium: boolean;
  status: string;
  productId?: string | null;
  expiresAt?: string | null;
  willRenew?: boolean;
  error?: string;
  statusCode?: number;
}

async function syncOneUserFromRevenueCat(
  admin: SupabaseClient,
  rcKey: string,
  targetUid: string
): Promise<SingleUserSyncResult> {
  const res = await fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(targetUid)}`,
    {
      headers: {
        Authorization: `Bearer ${rcKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(RC_API_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    return { ok: false, isPremium: false, status: "api_error", error: "REVENUECAT_API_ERROR", statusCode: res.status };
  }

  const json = (await res.json()) as RcSubscriberResponse;
  const entitlements = json?.subscriber?.entitlements ?? {};
  const subscriptions = json?.subscriber?.subscriptions ?? {};
  const rejectSandbox =
    (Deno.env.get("REJECT_SANDBOX_WEBHOOKS") ?? "").trim().toLowerCase() === "true";
  const now = Date.now();

  let hasAutoRenewInBuffer = false;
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
    const inGrace = Boolean(subMeta?.billing_issues_detected_at);
    const willRenew = !isRefunded && !isRejectedSandbox && !subMeta?.unsubscribe_detected_at;

    const isStrictlyActive =
      !isRefunded && !isRejectedSandbox && (effectiveExpMs === null || effectiveExpMs > now);
    const isWithinRenewalBuffer =
      !isRefunded &&
      !isRejectedSandbox &&
      !isStrictlyActive &&
      willRenew &&
      effectiveExpMs !== null &&
      effectiveExpMs > 0 &&
      effectiveExpMs + RENEWAL_GRACE_BUFFER_MS > now;

    if (isStrictlyActive || isWithinRenewalBuffer) {
      if (isWithinRenewalBuffer) {
        hasAutoRenewInBuffer = true;
      }
      const status = inGrace ? "grace_period" : "active";
      const expiresAt =
        effectiveExpMs !== null && effectiveExpMs > 0
          ? new Date(effectiveExpMs).toISOString()
          : ent.expires_date ?? null;

      const { error: upsertErr } = await admin.from("user_subscriptions").upsert(
        {
          user_id: targetUid,
          entitlement_id: "premium",
          product_id: prodId,
          store: subMeta?.store ?? "PLAY_STORE",
          status,
          expires_at: expiresAt,
          will_renew: willRenew,
          revenuecat_app_user_id: targetUid,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );

      if (upsertErr) {
        return { ok: false, isPremium: false, status: "db_error", error: "DB_UPSERT_FAILED" };
      }

      return {
        ok: true,
        isPremium: true,
        status,
        productId: prodId,
        expiresAt,
        willRenew,
      };
    }
  }

  // 有効な Entitlement が RevenueCat 上に見つからない場合、猶予期間外のみ失効更新
  if (!hasAutoRenewInBuffer) {
    const { data: existing } = await admin
      .from("user_subscriptions")
      .select("user_id, revenuecat_app_user_id")
      .eq("user_id", targetUid)
      .maybeSingle();

    if (existing?.revenuecat_app_user_id) {
      await admin
        .from("user_subscriptions")
        .update({
          status: "expired",
          will_renew: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUid);
    }
  }

  return {
    ok: true,
    isPremium: false,
    status: "inactive",
  };
}

/**
 * 購入直後・復元直後・自動更新遅延時に RevenueCat REST API へ直接問い合わせて
 * Supabase の public.user_subscriptions を即時同期する Edge Function
 * （本人およびペア共有相手の課金状態も同期し、Webhook遅延による一時ロックを防止する）
 */
Deno.serve(async (req: Request) => {
  const origin = (req.headers.get("Origin") ?? "").trim();
  const corsHeaders = buildCorsHeaders(origin);
  const jsonResponse = (body: Record<string, unknown>, status = 200): Response =>
    makeJsonResponse(body, status, corsHeaders);

  if (origin && !isOriginAllowed(origin)) {
    return jsonResponse({ error: "ORIGIN_NOT_ALLOWED" }, 403);
  }
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "METHOD_NOT_ALLOWED" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const adminKey = getAdminKey();
  if (!supabaseUrl || !adminKey) {
    return jsonResponse({ error: "SERVER_CONFIG_MISSING" }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return jsonResponse({ error: "UNAUTHORIZED" }, 401);
  }

  const admin = createClient(supabaseUrl, adminKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: authError,
  } = await admin.auth.getUser(token);
  if (authError || !user) {
    return jsonResponse({ error: "UNAUTHORIZED" }, 401);
  }

  const uid = user.id;

  // [CRITICAL-3 / M-3] Isolate ローカルL1 + DB永続L2（ユーザー単位＋全体バースト上限）で RevenueCat REST API 枯渇 DoS を完全防止
  let throttled = isRateLimited(uid);
  if (!throttled) {
    const [{ data: userRlOk, error: userRlErr }, { data: globalRlOk, error: globalRlErr }] =
      await Promise.all([
        admin.rpc("check_and_record_rate_limit", {
          p_scope: "sync_subscription_user",
          p_rate_key: uid,
          p_window_seconds: 60,
          p_max_hits: MAX_SYNCS_PER_WINDOW,
        }),
        admin.rpc("check_and_record_rate_limit", {
          p_scope: "sync_subscription_global",
          p_rate_key: "all",
          p_window_seconds: 60,
          p_max_hits: GLOBAL_MAX_SYNCS_PER_MINUTE,
        }),
      ]);
    if ((!userRlErr && !userRlOk) || (!globalRlErr && !globalRlOk)) {
      throttled = true;
    }
  }

  if (throttled) {
    const { data: myMember } = await admin
      .from("pair_members")
      .select("pair_id")
      .eq("user_id", uid)
      .maybeSingle();

    const targetIds = [uid];
    if (myMember?.pair_id) {
      const { data: partnerMember } = await admin
        .from("pair_members")
        .select("user_id")
        .eq("pair_id", myMember.pair_id)
        .neq("user_id", uid)
        .maybeSingle();
      if (partnerMember?.user_id) {
        targetIds.push(partnerMember.user_id as string);
      }
    }

    const { data: cachedSubs } = await admin
      .from("user_subscriptions")
      .select("user_id, status, product_id, expires_at, will_renew")
      .in("user_id", targetIds);

    const selfRow = (cachedSubs ?? []).find((s) => s.user_id === uid) ?? null;
    const partnerRow = (cachedSubs ?? []).find((s) => s.user_id !== uid) ?? null;
    const selfActive = isDbRowActive(selfRow);
    const partnerActive = !selfActive && isDbRowActive(partnerRow);
    const activeRow = selfActive ? selfRow : partnerActive ? partnerRow : null;

    return jsonResponse({
      ok: true,
      synced: false,
      throttled: true,
      isPremium: Boolean(activeRow),
      paidByPartner: partnerActive,
      status: activeRow?.status ?? "inactive",
      productId: activeRow?.product_id ?? null,
      expiresAt: activeRow?.expires_at ?? null,
      willRenew: Boolean(activeRow?.will_renew),
    });
  }

  const rcKey = (Deno.env.get("REVENUECAT_SECRET_API_KEY") ?? "").trim();
  if (!rcKey) {
    // Secret API Key 未設定時はエラーにせず Webhook 到着待ちへフォールバックさせる
    return jsonResponse({
      ok: true,
      synced: false,
      reason: "REVENUECAT_SECRET_NOT_CONFIGURED",
    });
  }

  try {
    const selfRes = await syncOneUserFromRevenueCat(admin, rcKey, uid);
    if (!selfRes.ok) {
      return jsonResponse(
        {
          ok: false,
          synced: false,
          error: selfRes.error ?? "REVENUECAT_API_ERROR",
          statusCode: selfRes.statusCode,
        },
        selfRes.error === "DB_UPSERT_FAILED" ? 500 : 502
      );
    }

    if (selfRes.isPremium) {
      return jsonResponse({
        ok: true,
        synced: true,
        isPremium: true,
        paidByPartner: false,
        status: selfRes.status,
        productId: selfRes.productId ?? null,
        expiresAt: selfRes.expiresAt ?? null,
        willRenew: Boolean(selfRes.willRenew),
      });
    }

    // 本人が未契約でも、ペア共有相手側が更新済みの可能性があるためパートナー分も確認
    const { data: myMember } = await admin
      .from("pair_members")
      .select("pair_id")
      .eq("user_id", uid)
      .maybeSingle();

    if (myMember?.pair_id) {
      const { data: partnerMember } = await admin
        .from("pair_members")
        .select("user_id")
        .eq("pair_id", myMember.pair_id)
        .neq("user_id", uid)
        .maybeSingle();

      if (partnerMember?.user_id) {
        const partnerRes = await syncOneUserFromRevenueCat(
          admin,
          rcKey,
          partnerMember.user_id as string
        );
        if (partnerRes.ok && partnerRes.isPremium) {
          return jsonResponse({
            ok: true,
            synced: true,
            isPremium: true,
            paidByPartner: true,
            status: partnerRes.status,
            productId: partnerRes.productId ?? null,
            expiresAt: partnerRes.expiresAt ?? null,
            willRenew: Boolean(partnerRes.willRenew),
          });
        }
      }
    }

    return jsonResponse({
      ok: true,
      synced: true,
      isPremium: false,
      paidByPartner: false,
      status: "inactive",
    });
  } catch {
    return jsonResponse({ ok: false, synced: false, error: "SYNC_FAILED" }, 502);
  }
});

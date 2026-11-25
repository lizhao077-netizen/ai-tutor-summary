import { NextResponse } from "next/server";
import {
  isMissingAnalyticsColumnError,
  runWithLegacySchemaFallback,
} from "@/lib/analytics-compat";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isKnownActionType, sanitizeLogMetadata } from "@/lib/log-privacy";

/** Validates and normalises the source field. Falls back to null for old clients. */
function normaliseSource(raw: unknown): "web" | "miniapp" | null {
  if (raw === "web" || raw === "miniapp") return raw;
  return null;
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > 65536) {
      return NextResponse.json({ error: "Log payload too large" }, { status: 413 });
    }
    const body = JSON.parse(rawBody);
    const {
      generationId,
      actionType,
      metadata: rawMetadata,
      contentConsent,
      installation_id,
      session_id,
      source: rawSource,
      event_id,
      voice_session_id,
    } = body as {
      generationId?: number;
      actionType: string;
      metadata?: Record<string, unknown>;
      contentConsent?: boolean;
      installation_id?: string;
      session_id?: string;
      source?: string;
      event_id?: string;
      voice_session_id?: string;
    };

    if (!isKnownActionType(actionType)) {
      return NextResponse.json({ error: "Invalid actionType" }, { status: 400 });
    }

    const metadata = sanitizeLogMetadata(actionType, rawMetadata, contentConsent === true);

    const source = normaliseSource(rawSource);
    const supabase = getSupabaseAdmin();
    let degraded = false;

    // ─── Event idempotency ───
    // If event_id is present and already seen, return success without re-inserting.
    if (event_id) {
      const existingActionResult = await runWithLegacySchemaFallback(
        () =>
          supabase
            .from("action_logs")
            .select("id, generation_id")
            .eq("event_id", event_id)
            .maybeSingle(),
        async () => ({ data: null, error: null }),
      );
      degraded ||= existingActionResult.degraded;

      if (existingActionResult.error) {
        console.error("action idempotency check failed:", existingActionResult.error);
        return NextResponse.json({ error: "Failed to check action event" }, { status: 500 });
      }

      const existingAction = existingActionResult.data;

      if (existingAction) {
        const dbGenId = (existingAction as { generation_id: number | null }).generation_id;
        return NextResponse.json({ id: dbGenId ?? generationId, ok: true, idempotent: true });
      }
    }

    // For generate events, gid must come from the DB row — never fall back to a
    // client-supplied generationId from a previous cycle. Non-generate events
    // (copy, quick-action, etc.) keep using their supplied generation ID as before.
    let gid: number | undefined = actionType === "generate" ? undefined : generationId;

    // ─── "generate": create generation_logs row ───
    if (actionType === "generate" && metadata) {
      const genInsert: Record<string, unknown> = {
        input_text: "",
        input_length: (metadata.inputLength as number) || 0,
        used_voice: (metadata.usedVoice as boolean) || false,
        subject: (metadata.subject as string) || null,
        status: "started",
        started_at: new Date().toISOString(),
        installation_id: installation_id || null,
        session_id: session_id || null,
        source,
        voice_session_id: voice_session_id || null,
      };
      if (event_id) genInsert.event_id = event_id;

      const legacyGenInsert = {
        input_text: "",
        input_length: (metadata.inputLength as number) || 0,
        used_voice: (metadata.usedVoice as boolean) || false,
      };

      const generationResult = await runWithLegacySchemaFallback(
        () =>
          supabase
            .from("generation_logs")
            .insert(genInsert as never)
            .select("id")
            .single(),
        () =>
          supabase
            .from("generation_logs")
            .insert(legacyGenInsert as never)
            .select("id")
            .single(),
      );
      degraded ||= generationResult.degraded;
      const { data, error } = generationResult;

      if (error) {
        // Handle concurrent duplicate generate event (23505 on partial unique index)
        if (error.code === "23505" && event_id) {
          const { data: existingGen } = await supabase
            .from("generation_logs")
            .select("id")
            .eq("event_id", event_id)
            .maybeSingle();
          if (existingGen) {
            gid = (existingGen as { id: number }).id;
          }
        }
        // If gid is still undefined after all recovery attempts, fail.
        // Never fall back to a client-supplied generationId for generate events.
        if (!gid) {
          console.error("generate insert failed:", error);
          return NextResponse.json({ error: "Failed to create generation record" }, { status: 500 });
        }
      } else if (data) {
        gid = (data as { id: number }).id;
      }

      // Backfill prior voice actions with this generation_id
      if (voice_session_id && gid) {
        const { error: backfillError } = await supabase
          .from("action_logs")
          .update({ generation_id: gid } as never)
          .is("generation_id", null)
          .eq("voice_session_id", voice_session_id);

        if (isMissingAnalyticsColumnError(backfillError)) {
          degraded = true;
        } else if (backfillError) {
          console.error("voice action backfill failed:", backfillError);
        }
      }
    }

    // ─── "generate_complete": update generation_logs with success ───
    if (actionType === "generate_complete" && metadata) {
      const targetId = (metadata.generationId as number) || gid;
      if (targetId) {
        const completeResult = await runWithLegacySchemaFallback(
          () =>
            supabase
              .from("generation_logs")
              .update({
                output_text: (metadata.outputText as string) || "",
                generation_ms: (metadata.generationMs as number) || 0,
                iteration_count: (metadata.iterationCount as number) || 0,
                completed: true,
                status: "completed",
                completed_at: new Date().toISOString(),
              } as never)
              .eq("id", targetId),
          () =>
            supabase
              .from("generation_logs")
              .update({
                output_text: (metadata.outputText as string) || "",
                generation_ms: (metadata.generationMs as number) || 0,
                iteration_count: (metadata.iterationCount as number) || 0,
                completed: true,
              } as never)
              .eq("id", targetId),
        );
        degraded ||= completeResult.degraded;
        if (completeResult.error) {
          console.error("generation completion update failed:", completeResult.error);
          return NextResponse.json({ error: "Failed to complete generation record" }, { status: 500 });
        }
      }
    }

    // ─── "generate_error": mark generation with terminal status ───
    if (actionType === "generate_error" && metadata) {
      const targetId = (metadata.generationId as number) || gid;
      // Whitelist terminal generation statuses; invalid client values become "error".
      // "completed" is intentionally excluded — it is only set by generate_complete.
      const VALID_TERMINAL_STATUSES = new Set(["error", "quota_rejected", "cancelled", "timeout"]);
      const rawStatus = (metadata.status as string) || "error";
      const status = VALID_TERMINAL_STATUSES.has(rawStatus) ? rawStatus : "error";
      if (targetId) {
        const errorResult = await runWithLegacySchemaFallback(
          () =>
            supabase
              .from("generation_logs")
              .update({
                completed: false,
                status,
                completed_at: new Date().toISOString(),
              } as never)
              .eq("id", targetId),
          () =>
            supabase
              .from("generation_logs")
              .update({ completed: false } as never)
              .eq("id", targetId),
        );
        degraded ||= errorResult.degraded;
        if (errorResult.error) {
          console.error("generation error update failed:", errorResult.error);
          return NextResponse.json({ error: "Failed to update generation record" }, { status: 500 });
        }
      }
    }

    // ─── "copy": update generation_logs, compute copy_delay_ms ───
    if (actionType === "copy" && gid) {
      // Fetch completed_at for delay computation
      const copyReadResult = await runWithLegacySchemaFallback(
        () =>
          supabase
            .from("generation_logs")
            .select("completed_at")
            .eq("id", gid)
            .maybeSingle(),
        async () => ({ data: null, error: null }),
      );
      degraded ||= copyReadResult.degraded;
      if (copyReadResult.error) {
        console.error("copy timing read failed:", copyReadResult.error);
        return NextResponse.json({ error: "Failed to read generation record" }, { status: 500 });
      }

      const genRow = copyReadResult.data;

      if (genRow) {
        const row = genRow as { completed_at: string | null };

        // Atomic first-copy delay: conditionally set copy_delay_ms only if still
        // NULL. The .is() filter acts as a database-level compare-and-swap so
        // concurrent copy events don't overwrite the first copy's delay.
        if (row.completed_at) {
          const completedAtMs = new Date(row.completed_at).getTime();
          const nowMs = Date.now();
          const delay = Math.max(0, nowMs - completedAtMs);

          const { error: delayError } = await supabase
              .from("generation_logs")
              .update({ copy_delay_ms: delay } as never)
              .eq("id", gid)
              .is("copy_delay_ms", null);

          if (isMissingAnalyticsColumnError(delayError)) {
            degraded = true;
          } else if (delayError) {
            console.error("copy delay update failed:", delayError);
            return NextResponse.json({ error: "Failed to update copy timing" }, { status: 500 });
          }
        }
      }

      // copied is part of the original schema, so it remains available in legacy mode.
      const { error: copiedError } = await supabase
        .from("generation_logs")
        .update({ copied: true } as never)
        .eq("id", gid);
      if (copiedError) {
        console.error("copied update failed:", copiedError);
        return NextResponse.json({ error: "Failed to mark generation copied" }, { status: 500 });
      }
    }

    // ─── Insert action_logs row ───
    const actionLogEntry: Record<string, unknown> = {
      action_type: actionType,
    };
    if (gid) actionLogEntry.generation_id = gid;
    if (event_id) actionLogEntry.event_id = event_id;
    if (installation_id) actionLogEntry.installation_id = installation_id;
    if (session_id) actionLogEntry.session_id = session_id;
    if (source) actionLogEntry.source = source;
    if (voice_session_id) actionLogEntry.voice_session_id = voice_session_id;
    if (metadata && Object.keys(metadata).length > 0) {
      actionLogEntry.metadata = metadata;
    }

    const legacyActionLogEntry: Record<string, unknown> = {
      action_type: actionType,
    };
    if (gid) legacyActionLogEntry.generation_id = gid;
    if (metadata && Object.keys(metadata).length > 0) {
      legacyActionLogEntry.metadata = metadata;
    }

    const actionInsertResult = await runWithLegacySchemaFallback(
      () => supabase.from("action_logs").insert(actionLogEntry as never),
      () => supabase.from("action_logs").insert(legacyActionLogEntry as never),
    );
    degraded ||= actionInsertResult.degraded;
    const insertErr = actionInsertResult.error;

    if (insertErr) {
      // PostgreSQL unique violation (23505) on event_id partial unique index
      // → idempotent success: the event was already recorded by a concurrent request
      if (insertErr.code === "23505") {
        return NextResponse.json({ id: gid, ok: true, idempotent: true });
      }
      console.error("action_logs insert error:", insertErr);
      return NextResponse.json({ error: "Failed to create action record" }, { status: 500 });
    }

    return NextResponse.json({ id: gid, ok: true, degraded });
  } catch (e) {
    console.error("/api/log error:", e);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

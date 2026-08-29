// =============================================================================
// app/api/fms/route.ts
// Server-side proxy to the Google Apps Script Web App.
//
// WHY THIS EXISTS
//  - Keeps GS_API_KEY on the server (never shipped to the browser).
//  - Avoids all browser CORS problems with script.google.com.
//
// .env.local
//  GS_WEBAPP_URL=https://script.google.com/macros/s/AKfycb....../exec
//  GS_API_KEY=FMS-SECRET-KEY-CHANGE-ME
// =============================================================================

import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Resume upload + PDF e-mail can take a while.
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const webAppUrl = process.env.GS_WEBAPP_URL;
  const apiKey = process.env.GS_API_KEY || "";

  if (!webAppUrl) {
    return NextResponse.json(
      { ok: false, error: "GS_WEBAPP_URL is not set in .env.local" },
      { status: 500 }
    );
  }

  let body: { action?: string; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.action) {
    return NextResponse.json({ ok: false, error: "action is required" }, { status: 400 });
  }

  try {
    const upstream = await fetch(webAppUrl, {
      method: "POST",
      // text/plain avoids the Apps Script pre-flight problem entirely.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: body.action, payload: body.payload ?? {}, apiKey }),
      redirect: "follow",
      cache: "no-store",
    });

    const text = await upstream.text();

    try {
      return NextResponse.json(JSON.parse(text), {
        headers: { "Cache-Control": "no-store, max-age=0" },
      });
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Apps Script did not return JSON. Re-deploy the Web App with " +
            'Execute as "Me" and Access "Anyone". Raw response: ' +
            text.slice(0, 400),
        },
        { status: 502 }
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: "Upstream error: " + message }, { status: 502 });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    data: { info: "FMS proxy is alive. Use POST with { action, payload }." },
  });
}
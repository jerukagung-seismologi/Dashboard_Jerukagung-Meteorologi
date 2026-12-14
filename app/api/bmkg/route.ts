import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_BMKG_ADM4,
  isValidAdm4,
  normalizeBMKGPayload,
  extractBMKGLocation,
  type BMKGApiResponse,
} from "@/lib/FetchingBMKGPrediction";

export const revalidate = 600; // 10 menit

const BMKG_API_BASE = "https://api.bmkg.go.id/publik/prakiraan-cuaca";
const REQUEST_TIMEOUT_MS = 10_000;

export async function GET(request: NextRequest) {
  const rawAdm4 = request.nextUrl.searchParams.get("adm4")?.trim();
  const adm4 = rawAdm4 && rawAdm4.length > 0 ? rawAdm4 : DEFAULT_BMKG_ADM4;

  if (!isValidAdm4(adm4)) {
    const body: BMKGApiResponse = {
      ok: false,
      adm4,
      lokasi: null,
      data: [],
      count: 0,
      fetchedAt: new Date().toISOString(),
      error: "Parameter adm4 tidak valid. Gunakan format XX.XX.XX.XXXX (contoh: 33.05.05.2009).",
    };
    return NextResponse.json(body, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const targetUrl = `${BMKG_API_BASE}?adm4=${encodeURIComponent(adm4)}`;
    const response = await fetch(targetUrl, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "Dashboard-Jerukagung-Meteorologi/1.2",
      },
      next: { revalidate: 600 },
    });

    if (!response.ok) {
      const body: BMKGApiResponse = {
        ok: false,
        adm4,
        lokasi: null,
        data: [],
        count: 0,
        fetchedAt: new Date().toISOString(),
        error: `BMKG API mengembalikan status ${response.status}.`,
      };
      return NextResponse.json(body, {
        status: response.status >= 500 ? 502 : response.status,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const rawJson: unknown = await response.json();
    const normalized = normalizeBMKGPayload(rawJson);
    const lokasi = extractBMKGLocation(rawJson);

    const body: BMKGApiResponse = {
      ok: true,
      adm4,
      lokasi,
      data: normalized,
      count: normalized.length,
      fetchedAt: new Date().toISOString(),
    };

    return NextResponse.json(body, {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=600, stale-while-revalidate=300",
      },
    });
  } catch (error: unknown) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const message = isAbort
      ? "Permintaan ke API BMKG melebihi batas waktu (timeout 10 detik)."
      : error instanceof Error
        ? error.message
        : "Gagal mengambil data dari API BMKG.";

    const body: BMKGApiResponse = {
      ok: false,
      adm4,
      lokasi: null,
      data: [],
      count: 0,
      fetchedAt: new Date().toISOString(),
      error: message,
    };

    return NextResponse.json(body, {
      status: isAbort ? 504 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

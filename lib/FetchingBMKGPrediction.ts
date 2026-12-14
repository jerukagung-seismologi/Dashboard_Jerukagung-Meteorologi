export const DEFAULT_BMKG_ADM4 = "33.05.05.2009";

const ADM4_PATTERN = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;

export function isValidAdm4(adm4: string): boolean {
  return ADM4_PATTERN.test(adm4.trim());
}

export interface BMKGLocation {
  adm1?: string;
  adm2?: string;
  adm3?: string;
  adm4?: string;
  provinsi?: string;
  kotkab?: string;
  kecamatan?: string;
  desa?: string;
  lon?: number;
  lat?: number;
  timezone?: string;
}

export interface BMKGOutputData {
  datetime: string;
  t: number;
  tcc: number;
  tp: number;
  weather: number;
  weather_desc: string;
  weather_desc_en: string;
  wd_deg: number;
  wd: string;
  wd_to: string;
  ws: number;
  hu: number;
  vs: number;
  vs_text: string;
  time_index: string;
  analysis_date: string;
  image: string;
  utc_datetime: string;
  local_datetime: string;
}

export interface BMKGApiResponse {
  ok: boolean;
  adm4: string;
  lokasi: BMKGLocation | null;
  data: BMKGOutputData[];
  count: number;
  fetchedAt: string;
  error?: string;
}

function deepFlatten(arr: unknown[]): unknown[] {
  return arr.reduce<unknown[]>((acc, v) => {
    if (Array.isArray(v)) return acc.concat(deepFlatten(v));
    acc.push(v);
    return acc;
  }, []);
}

function toFiniteNumber(value: unknown, fallback: number = NaN): number {
  if (value === null || value === undefined || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function toRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function mapForecastItem(raw: unknown): BMKGOutputData | null {
  const item = toRecord(raw);
  if (!item) return null;

  return {
    datetime: String(item.datetime ?? ""),
    t: toFiniteNumber(item.t),
    tcc: toFiniteNumber(item.tcc),
    tp: toFiniteNumber(item.tp, 0),
    weather: toFiniteNumber(item.weather, 0),
    weather_desc: String(item.weather_desc ?? ""),
    weather_desc_en: String(item.weather_desc_en ?? ""),
    wd_deg: toFiniteNumber(item.wd_deg),
    wd: String(item.wd ?? ""),
    wd_to: String(item.wd_to ?? ""),
    ws: toFiniteNumber(item.ws),
    hu: toFiniteNumber(item.hu),
    vs: toFiniteNumber(item.vs),
    vs_text: String(item.vs_text ?? ""),
    time_index: String(item.time_index ?? ""),
    analysis_date: String(item.analysis_date ?? ""),
    image: String(item.image ?? ""),
    utc_datetime: String(item.utc_datetime ?? ""),
    local_datetime: String(item.local_datetime ?? ""),
  };
}

/**
 * Ekstrak metadata lokasi BMKG dari payload mentah atau payload internal.
 */
export function extractBMKGLocation(input: unknown): BMKGLocation | null {
  const obj = toRecord(input);
  if (!obj) return null;

  const direct = toRecord(obj.lokasi);
  if (direct) return direct as BMKGLocation;

  if (Array.isArray(obj.data) && obj.data.length > 0) {
    const first = toRecord(obj.data[0]);
    const nestedLokasi = first ? toRecord(first.lokasi) : null;
    if (nestedLokasi) return nestedLokasi as BMKGLocation;
  }

  return null;
}

/**
 * Normalisasi berbagai bentuk respons BMKG (raw BMKG API, wrapper /api/bmkg, atau array datar)
 * menjadi BMKGOutputData[].
 */
export function normalizeBMKGPayload(input: unknown): BMKGOutputData[] {
  if (!input) return [];

  // 1. Array datar BMKGOutputData[] atau nested array [ [{ lokasi, cuaca }] ]
  if (Array.isArray(input)) {
    const flattened = deepFlatten(input);
    const withCuaca = flattened.find((x) => {
      const rec = toRecord(x);
      return rec && Array.isArray(rec.cuaca);
    });
    if (withCuaca) {
      const rec = toRecord(withCuaca)!;
      return deepFlatten(rec.cuaca as unknown[])
        .map(mapForecastItem)
        .filter((x): x is BMKGOutputData => x !== null);
    }

    return flattened
      .map(mapForecastItem)
      .filter((x): x is BMKGOutputData => x !== null && (x.datetime !== "" || x.local_datetime !== "" || Number.isFinite(x.t)));
  }

  const obj = toRecord(input);
  if (!obj || !Array.isArray(obj.data)) return [];

  // 2. Bentuk wrapper /api/bmkg: { ok: true, data: BMKGOutputData[] }
  // atau bentuk BMKG mentah: { lokasi, data: [ { lokasi, cuaca: [[...]] } ] }
  const firstEntry = toRecord(obj.data[0]);
  if (firstEntry && ("cuaca" in firstEntry)) {
    const cuacaGroups = obj.data.flatMap((entry) => {
      const rec = toRecord(entry);
      return rec && Array.isArray(rec.cuaca) ? rec.cuaca : [];
    });
    return deepFlatten(cuacaGroups)
      .map(mapForecastItem)
      .filter((x): x is BMKGOutputData => x !== null);
  }

  return obj.data
    .map(mapForecastItem)
    .filter((x): x is BMKGOutputData => x !== null);
}

/**
 * Fetch prakiraan cuaca BMKG melalui endpoint internal `/api/bmkg`
 * agar terhindar dari blokir CORS di browser dan memanfaatkan cache server.
 * @param adm4 - Kode administrasi level 4 (desa/kelurahan), default 33.05.05.2009
 */
export async function fetchBMKGData(adm4: string = DEFAULT_BMKG_ADM4): Promise<BMKGOutputData[]> {
  const targetAdm4 = adm4?.trim() || DEFAULT_BMKG_ADM4;
  if (!isValidAdm4(targetAdm4)) {
    console.warn(`Invalid adm4 code provided to fetchBMKGData: "${targetAdm4}"`);
    return [];
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12_000);

  try {
    const apiUrl = `/api/bmkg?adm4=${encodeURIComponent(targetAdm4)}`;
    const response = await fetch(apiUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      console.warn(`BMKG proxy endpoint returned HTTP ${response.status}`);
      return [];
    }

    const json: unknown = await response.json();
    const record = toRecord(json);
    if (record && record.ok === false) {
      console.warn("BMKG proxy returned error:", record.error ?? "Unknown error");
      return [];
    }

    return normalizeBMKGPayload(json);
  } catch (error: unknown) {
    console.error("Error fetching BMKG data:", error instanceof Error ? error.message : error);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

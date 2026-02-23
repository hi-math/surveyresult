import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * POST body: { csv: string } (UTF-8 CSV 문자열)
 * 응답: CP949로 인코딩된 CSV 파일 (한글 깨짐 방지)
 */
export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const csv = typeof payload?.csv === "string" ? payload.csv : "";
    const filename = typeof payload?.filename === "string" ? payload.filename : "export.csv";

    if (!csv) {
      return NextResponse.json(
        { error: "csv string required" },
        { status: 400 }
      );
    }

    const iconv = await import("iconv-lite");
    const buf = iconv.default.encode(csv, "cp949") as Buffer;
    // Content-Disposition 헤더는 ASCII만 허용 (실제 저장 이름은 클라이언트 a.download로 지정됨)
    const safeName =
      filename.replace(/[^\x20-\x7E]/g, "_").replace(/\s+/g, "_").slice(0, 100) || "export.csv";
    const bytes = new Uint8Array(buf.length);
    bytes.set(buf);

    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "text/csv; charset=cp949",
        "Content-Disposition": `attachment; filename="${safeName}"`,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[export-csv]", message, e);
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}

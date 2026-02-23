import { NextResponse } from "next/server";

/**
 * 서버에서 환경 변수가 보이는지 확인합니다.
 * 값은 노출하지 않고, 설정 여부만 반환합니다.
 */
export async function GET() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  return NextResponse.json({
    apiKeySet: typeof apiKey === "string" && apiKey.length > 0,
    projectIdSet: typeof projectId === "string" && projectId.length > 0,
    firebaseConfigured:
      typeof apiKey === "string" &&
      apiKey.length > 0 &&
      typeof projectId === "string" &&
      projectId.length > 0,
  });
}

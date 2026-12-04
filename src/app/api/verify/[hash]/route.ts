import { NextRequest, NextResponse } from "next/server";
import { findHashOnChain } from "@/lib/evm";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ hash: string }> }
) {
  try {
    const result = await findHashOnChain((await params).hash);
    const status = !result.validFormat ? 400 : result.verified ? 200 : 404;
    return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ verified: false, error: "A rede está indisponível. Aguarde e tente novamente; a indisponibilidade não invalida o registro." }, { status: 503 });
  }
}

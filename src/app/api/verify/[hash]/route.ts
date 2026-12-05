import { NextRequest, NextResponse } from "next/server";
import { findHashOnChain } from "@/lib/evm";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ hash: string }> }
) {
  try {
    const txHash = req.nextUrl.searchParams.get("txHash") || undefined;
    const caseId = req.nextUrl.searchParams.get("caseId") || undefined;
    const ruleVersion = req.nextUrl.searchParams.get("ruleVersion") || undefined;
    if (caseId && caseId.length > 160 || ruleVersion && ruleVersion.length > 160) {
      return NextResponse.json({ verified: false, error: "Os dados de contexto excedem o limite permitido." }, { status: 400 });
    }
    const result = await findHashOnChain((await params).hash, txHash, caseId);
    if (result.verified && ruleVersion && (!('ruleVersion' in result) || result.ruleVersion !== ruleVersion)) {
      return NextResponse.json({ ...result, verified: false, error: "A versão da regra não corresponde ao evento da transação." }, { status: 200, headers: { "Cache-Control": "no-store" } });
    }
    const status = !result.validFormat ? 400 : result.verified ? 200 : 404;
    return NextResponse.json(result, { status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ verified: false, error: "A rede está indisponível. Aguarde e tente novamente; a indisponibilidade não invalida o registro." }, { status: 503 });
  }
}

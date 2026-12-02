import { NextResponse } from "next/server";
import { z } from "zod";
import { isNextControlFlowError, requireStaff } from "@/lib/admin/authorization";
import { areaRoles } from "@/lib/admin/constants";
import { readCustomerOrderHistoryForSession } from "@/lib/admin/customers";

/**
 * Previous orders for one incomplete checkout, fetched client-side by
 * PreviousOrdersLoader. Its own Worker invocation gets its own 10 ms
 * CPU budget, so the history read no longer counts against the detail
 * page's server render (which 1102'd deterministically with the read
 * in it). Thin handler only: staff check (recovery area) → session
 * phone → the shared history core. Only GET is exported.
 */
export const dynamic = "force-dynamic";

const phoneRowSchema = z.object({ phone: z.string() });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) {
      return NextResponse.json({ unavailable: true }, { status: 404 });
    }
    const session = await requireStaff(areaRoles("recovery"));
    const sessionResult = await session.client
      .from("checkout_sessions")
      .select("phone")
      .eq("id", id)
      .maybeSingle();
    if (sessionResult.error || !sessionResult.data) {
      return NextResponse.json({ unavailable: true }, { status: 404 });
    }
    const phoneParsed = phoneRowSchema.safeParse(sessionResult.data);
    if (!phoneParsed.success) {
      return NextResponse.json({ unavailable: true }, { status: 404 });
    }
    const history = await readCustomerOrderHistoryForSession(session, phoneParsed.data.phone);
    return NextResponse.json(history);
  } catch (error) {
    if (isNextControlFlowError(error)) throw error;
    return NextResponse.json({ unavailable: true }, { status: 503 });
  }
}

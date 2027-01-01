import { NextResponse } from "next/server";

// Adviser note (Dec 2026): interns no longer dispute deductions here; the adviser excuses or
// revokes one directly. Kept so an old page gets a clear answer instead of a 404.
export async function POST() {
  return NextResponse.json(
    { error: "Talk to your adviser: they can excuse or revoke a deduction directly." },
    { status: 410 }
  );
}

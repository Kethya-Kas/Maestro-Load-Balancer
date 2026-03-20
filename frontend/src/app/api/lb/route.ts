import { exec } from "child_process";
import { promisify } from "util";
import path from "path";
import { NextResponse } from "next/server";

const execAsync = promisify(exec);

// docker-compose.yml lives one level above the frontend directory
const COMPOSE_DIR = path.join(process.cwd(), "..");

/** POST /api/lb  → docker compose --profile loadgen up -d */
export async function POST() {
  try {
    const { stdout, stderr } = await execAsync(
      "docker compose --profile loadgen up -d",
      { cwd: COMPOSE_DIR, timeout: 120_000 },
    );
    return NextResponse.json({ ok: true, output: stdout || stderr });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

/** DELETE /api/lb  → docker compose --profile loadgen down */
export async function DELETE() {
  try {
    const { stdout, stderr } = await execAsync(
      "docker compose --profile loadgen down",
      { cwd: COMPOSE_DIR, timeout: 60_000 },
    );
    return NextResponse.json({ ok: true, output: stdout || stderr });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

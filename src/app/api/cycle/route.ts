import { json } from "@/lib/http";
import { getPublicCycle } from "@/lib/orders";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cycle = await getPublicCycle();
    return json(cycle);
  } catch {
    return json({ error: "Unable to load the current delivery cycle." }, 500);
  }
}

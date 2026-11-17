import { auth } from "@/lib/auth";
import Dashboard from "./Dashboard";

export default async function WorkspacePage({ tab = "Dashboard" }: { tab?: string }) {
  const session = await auth();
  const identity = session as typeof session & { discordUserId?: string };
  return <Dashboard signedIn={Boolean(session)} userName={session?.user?.name ?? "Guest"} avatar={session?.user?.image ?? null} email={session?.user?.email ?? null} discordUserId={identity?.discordUserId ?? null} initialTab={tab} />;
}

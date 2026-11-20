import { auth } from "@/lib/auth";
import { isSystemAdminId } from "@/lib/owner";
import Dashboard from "./Dashboard";

export default async function WorkspacePage({ tab = "Dashboard" }: { tab?: string }) {
  const session = await auth();
  const identity = session as typeof session & { discordUserId?: string };
  const discordUserId = identity?.discordUserId ?? null;
  const isSystemAdmin = isSystemAdminId(discordUserId);
  return (
    <Dashboard
      signedIn={Boolean(session)}
      userName={session?.user?.name ?? "Guest"}
      avatar={session?.user?.image ?? null}
      email={session?.user?.email ?? null}
      discordUserId={discordUserId}
      isSystemAdmin={isSystemAdmin}
      initialTab={tab}
    />
  );
}

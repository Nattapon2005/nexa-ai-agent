import { redirect } from "next/navigation";
import { auth, managedGuilds } from "@/lib/auth";
import { isSystemAdminId } from "@/lib/owner";
import Dashboard from "@/components/Dashboard";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const session = await auth();
  if (!session) redirect("/api/auth/signin?callbackUrl=%2Fadmin");

  const identity = session as typeof session & { discordUserId?: string };
  const discordUserId = identity?.discordUserId ?? null;
  // Strictly restrict Admin Console to System Owner / explicit ADMIN_DISCORD_IDS only!
  if (!isSystemAdminId(discordUserId)) {
    redirect("/dashboard");
  }

  const guilds = await managedGuilds();
  const { section } = await searchParams;
  const initialTab = section === "users" ? "Users" : section === "servers" ? "Servers" : section === "activity" ? "Music Activity" : "Overview";
  return (
    <Dashboard
      signedIn
      userName={session.user?.name ?? "Discord user"}
      avatar={session.user?.image ?? null}
      discordUserId={discordUserId}
      isSystemAdmin
      adminMode
      initialTab={initialTab}
      initialGuilds={guilds.map(guild => ({ id: guild.id, name: guild.name, icon: guild.icon, isAdmin: true }))}
    />
  );
}

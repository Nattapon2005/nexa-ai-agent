import { redirect } from "next/navigation";
import { auth, managedGuilds } from "@/lib/auth";
import Dashboard from "@/components/Dashboard";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const session = await auth();
  if (!session) redirect("/api/auth/signin?callbackUrl=%2Fadmin");
  // Reuse the same Discord permissions as the existing administration API.
  const guilds = await managedGuilds();
  if (!guilds.length) redirect("/dashboard");
  const { section } = await searchParams;
  const initialTab = section === "users" ? "Users" : section === "servers" ? "Servers" : section === "activity" ? "Music Activity" : "Overview";
  return <Dashboard signedIn userName={session.user?.name ?? "Discord user"} avatar={session.user?.image ?? null} adminMode initialTab={initialTab} initialGuilds={guilds.map(guild => ({ id: guild.id, name: guild.name, icon: guild.icon, isAdmin: true }))} />;
}

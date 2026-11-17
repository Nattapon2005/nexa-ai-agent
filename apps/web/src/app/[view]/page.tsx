import { notFound } from "next/navigation";
import WorkspacePage from "@/components/WorkspacePage";
import { workspaceNav } from "@/components/navigation";

export default async function WorkspaceRoute({ params }: { params: Promise<{ view: string }> }) {
  const { view } = await params;
  const tab = view === "profile" ? "My Profile" : workspaceNav.find(item => item.href === `/${view}`)?.label;
  if (!tab) notFound();
  return <WorkspacePage tab={tab} />;
}

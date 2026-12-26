import { WorkspaceGate } from "@/server/workspace-gate";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <WorkspaceGate path="/prescriptions">{children}</WorkspaceGate>;
}

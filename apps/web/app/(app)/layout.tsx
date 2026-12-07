import { AppShell } from "@/components/shell";
import { QueryProvider } from "@/components/query";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <QueryProvider><AppShell>{children}</AppShell></QueryProvider>;
}

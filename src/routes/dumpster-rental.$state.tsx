import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/dumpster-rental/$state")({
  component: () => <Outlet />,
});

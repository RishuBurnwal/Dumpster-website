import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/projects")({
  component: () => <Outlet />,
});

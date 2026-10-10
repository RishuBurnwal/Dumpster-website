// @ts-nocheck — `/services` lands in routeTree.gen.ts on `vite build`.
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/projects/")({
  beforeLoad: () => {
    throw redirect({ to: "/services" });
  },
});

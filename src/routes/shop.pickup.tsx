import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/shop/pickup")({
  beforeLoad: () => {
    throw redirect({ to: "/shop/cart" });
  },
  component: () => null,
});

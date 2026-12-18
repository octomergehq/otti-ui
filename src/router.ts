import { createRouter } from "@richie-router/react";
import { routeTree } from "./route-tree.gen";

export const router = createRouter({
  routeTree,
});

declare module "@richie-router/react" {
  interface Register {
    router: typeof router;
  }
}

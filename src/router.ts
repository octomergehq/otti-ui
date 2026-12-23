import { createRouter } from "@richie-router/react";
import { appHistory } from "./app/navigation/app-history";
import { routeTree } from "./route-tree.gen";

export const router = createRouter({
  routeTree,
  ...(typeof window === "undefined" ? {} : { history: appHistory }),
});

declare module "@richie-router/react" {
  interface Register {
    router: typeof router;
  }
}

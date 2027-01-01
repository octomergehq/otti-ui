import { createRouter } from "@richie-router/react";
import { appHistory } from "./app/navigation/app-history";
import { isAppSidebar } from "./app/phone/bridge";
import { pageHistory } from "./app/phone/sidebar-view";
import { routeTree } from "./route-tree.gen";

export const router = createRouter({
  routeTree,
  ...(typeof window === "undefined" ? {} : { history: isAppSidebar ? pageHistory : appHistory }),
});

declare module "@richie-router/react" {
  interface Register {
    router: typeof router;
  }
}

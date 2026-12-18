import { createContext, useContext } from "react";
import { useNavigate } from "@richie-router/react";
import { z } from "zod";
import { APP_ROUTE_PATHS } from "../route-paths";
import { SETTINGS_PAGES } from "../settings/settings-sections";
import { defineWebMCPTool, useWebMCPTool } from "./use-webmcp-tool";

// Only the authenticated app shell enables tools; shared transcripts have no
// composer. The user id also invalidates callbacks when the account changes.
export const WebMCPAccountContext = createContext<string | null>(null);
export const useWebMCPAccount = () => useContext(WebMCPAccountContext);

const destinations = [
  { name: "new-chat", path: APP_ROUTE_PATHS.newChat },
  { name: "settings", path: APP_ROUTE_PATHS.settings },
  ...SETTINGS_PAGES.map((page) => ({ name: `settings/${page.id}`, path: page.path })),
];
const openPage = defineWebMCPTool({
  name: "r5d_open_page",
  description: "Open New Chat or an account settings page in this tab. Only navigates; does not create, send, or save anything.",
  schema: z.strictObject({ page: z.enum(destinations.map((page) => page.name) as [string, ...string[]]).describe("Destination page") }),
  readOnly: false,
});

export function PageTools() {
  const navigate = useNavigate();
  useWebMCPTool(openPage, ({ page }) => {
    const destination = destinations.find((entry) => entry.name === page)!;
    navigate({ to: destination.path });
    return { requestedPath: destination.path };
  }, "navigation");
  return null;
}

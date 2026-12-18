import { api } from "@/api/client";
import { authClient } from "@/platform-lib/auth-client";

/** The signed-in visitor's ID on a page anyone reads (a published chat's), read only while
 * signed in: asking a signed-out visitor's account would only fail. */
export function useSignedInUserId(): string | null {
  const session = authClient.useSession();
  const user = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, enabled: !!session.data, notifyOnChangeProps: ["data"] });
  return session.data && user.data?.status === 200 ? String(user.data.payload.id) : null;
}

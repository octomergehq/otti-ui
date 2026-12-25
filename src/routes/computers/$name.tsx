import { createFileRoute, useParams } from "@richie-router/react";
import { ComputerScreenPage } from "@/app/computers/computer-screen";

/** The live screen of one of the user's computers, such as a macOS VM. */
function ComputerScreenRoute() {
  const { name } = useParams() as { name: string };
  return <ComputerScreenPage key={name} name={name} />;
}

export const Route = createFileRoute("/computers/$name")({ component: ComputerScreenRoute });

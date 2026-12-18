import { createFileRoute } from "@richie-router/react";
import { WelcomePage } from "@/app/signup/WelcomePage";

export const Route = createFileRoute("/welcome")({ component: WelcomePage });

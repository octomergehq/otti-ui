import { createFileRoute } from "@richie-router/react";
import { SignInMethodsPage } from "@/app/settings/pages/SignInMethodsPage";

export const Route = createFileRoute("/settings/sign-in-methods")({ component: SignInMethodsPage });

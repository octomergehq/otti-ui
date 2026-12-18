import { createFileRoute } from "@richie-router/react";
import { SignInPage } from "@/app/signup/SignInPage";

export const Route = createFileRoute("/signin")({ component: SignInPage });

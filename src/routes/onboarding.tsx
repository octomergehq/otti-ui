import { createFileRoute } from "@richie-router/react";
import { OnboardingPage } from "@/app/onboarding/OnboardingPage";

export const Route = createFileRoute("/onboarding")({ component: OnboardingPage });

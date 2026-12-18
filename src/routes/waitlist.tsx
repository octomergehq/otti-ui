import { createFileRoute } from "@richie-router/react";
import { WaitlistPage } from "@/app/signup/WaitlistPage";

export const Route = createFileRoute("/waitlist")({ component: WaitlistPage });

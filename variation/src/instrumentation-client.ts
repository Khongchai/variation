import { Analytics } from "@/lib/analytics";

Analytics.start(process.env.NEXT_PUBLIC_POSTHOG_KEY, window.location.origin);

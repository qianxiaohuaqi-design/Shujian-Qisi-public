"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getSignInDestination } from "@/lib/auth";
import { COMPETITION_MODE } from "@/lib/competition-mode";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const session = params.get("session");
    const capability = params.get("capability");
    const query = new URLSearchParams();
    if (capability) query.set("capability", capability);
    params.getAll("tool").forEach(tool => query.append("tool", tool));
    const home = session ? `/home/${encodeURIComponent(session)}` : "/home";
    const chat = query.size ? `${home}?${query}` : home;

    if (!COMPETITION_MODE) {
      router.replace(chat);
      return;
    }
    void getSignInDestination(session || query.size ? chat : null).then(target => {
      // Administrators without a teacher assignment still open the product overview.
      if (active) router.replace(target === "/" ? "/guide" : target);
    });
    return () => { active = false; };
  }, [router]);

  return null;
}

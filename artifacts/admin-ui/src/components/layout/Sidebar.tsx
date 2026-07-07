import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Users,
  Fingerprint,
  Activity,
  PhoneCall,
} from "lucide-react";

export function Sidebar() {
  const [location] = useLocation();

  const links = [
    { href: "/", label: "Dashboard", icon: LayoutDashboard },
    { href: "/users", label: "Users", icon: Users },
    { href: "/protocols", label: "Protocols", icon: Fingerprint },
    { href: "/logs", label: "Call Logs", icon: Activity },
  ];

  return (
    <aside className="w-64 border-r border-sidebar-border bg-sidebar text-sidebar-foreground flex flex-col h-screen overflow-y-auto">
      <div className="h-16 flex items-center px-6 border-b border-sidebar-border font-mono">
        <div className="flex items-center gap-3">
          <PhoneCall className="h-5 w-5 text-primary" />
          <span className="font-bold tracking-tight uppercase text-lg">
            VoiceAdmin
          </span>
        </div>
      </div>
      <div className="flex-1 py-6 px-4 space-y-2">
        <div className="px-2 pb-2 text-xs font-mono text-muted-foreground uppercase tracking-wider">
          System Core
        </div>
        <nav className="space-y-1">
          {links.map((link) => {
            const isActive =
              location === link.href ||
              (link.href !== "/" && location.startsWith(link.href));
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 text-sm font-mono transition-colors border border-transparent",
                  isActive
                    ? "bg-accent/10 text-accent border-accent/20 font-bold"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {link.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="p-4 border-t border-sidebar-border">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="h-2 w-2 rounded-full bg-accent animate-pulse" />
          <span className="text-xs font-mono text-muted-foreground uppercase">
            System Online
          </span>
        </div>
      </div>
    </aside>
  );
}

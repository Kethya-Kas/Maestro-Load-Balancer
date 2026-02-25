"use client";

import { Badge } from "@/components/ui/badge";
import { Circle } from "lucide-react";

interface HeaderProps {
  connected?: boolean;
}

export default function Header({ connected = false }: HeaderProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/80 px-6 backdrop-blur">
      <h1 className="text-lg font-semibold">Load Balancer Dashboard</h1>
      <Badge variant={connected ? "default" : "secondary"} className="gap-1.5">
        <Circle
          className={`h-2 w-2 fill-current ${connected ? "text-green-400" : "text-muted-foreground"}`}
        />
        {connected ? "Live" : "Mock Data"}
      </Badge>
    </header>
  );
}

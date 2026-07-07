import React from "react";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground font-mono">
      <div className="text-center space-y-4 border border-destructive p-8 bg-destructive/10">
        <h1 className="text-6xl font-bold text-destructive">404</h1>
        <p className="text-xl text-muted-foreground uppercase tracking-widest">
          System Route Not Found
        </p>
      </div>
    </div>
  );
}

import React from "react";
import { cn } from "@/lib/utils";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "outline" | "danger";
  size?: "sm" | "md";
}

export function Button({ variant = "outline", size = "md", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-medium transition active:scale-95 disabled:opacity-50 disabled:active:scale-100",
        size === "sm" ? "h-8 px-2.5 text-xs" : "h-10 px-4 text-sm",
        variant === "primary" && "border-transparent bg-foreground text-background hover:bg-primary",
        variant === "outline" && "border-border/60 bg-background text-foreground hover:bg-muted/60",
        variant === "danger" && "border-border/60 bg-background text-destructive hover:bg-destructive/5",
        className,
      )}
      {...props}
    />
  );
}

export const inputClass =
  "h-10 w-full min-w-0 rounded-lg border border-border/70 bg-background px-3 text-sm placeholder:text-muted-foreground/60";

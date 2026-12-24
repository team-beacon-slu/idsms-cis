import * as React from "react";

import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-lg border border-input bg-white/90 py-1",
          type === "time" ? "px-2" : "px-3",
          "text-base shadow-[inset_0_1px_2px_rgb(18_49_83/0.05)] transition-[color,border-color,box-shadow] file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-white/5",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

// A native <select> that matches Input (height, border, focus), so a dropdown never sits
// shorter than the text box beside it; text-base on phones stops iOS zooming in.
export const selectClassName =
  "flex h-10 w-full cursor-pointer rounded-lg border border-input bg-white/90 px-3 py-1 text-base text-foreground shadow-[inset_0_1px_2px_rgb(18_49_83/0.05)] transition-[border-color,box-shadow] focus-visible:border-brand-600 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-white/5";

export { Input };

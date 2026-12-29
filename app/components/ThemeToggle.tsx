"use client";

import { useSyncExternalStore } from "react";

// The theme lives on <html> as the class "dark". app/layout.tsx sets it before the first paint.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}
const isDarkNow = () => document.documentElement.classList.contains("dark");

export default function ThemeToggle() {
  const isDark = useSyncExternalStore(subscribe, isDarkNow, () => false);

  const toggle = () => {
    localStorage.setItem("praxis-theme", isDark ? "light" : "dark");
    document.documentElement.classList.toggle("dark", !isDark);
  };

  return (
    <button type="button" onClick={toggle} className="cursor-pointer py-2 hover:text-foreground hover:underline">
      {isDark ? "Light theme" : "Dark theme"}
    </button>
  );
}

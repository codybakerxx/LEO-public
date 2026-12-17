// Widget color themes. Each person picks the colors of the widget on *their* phone.
export const THEMES: Record<string, { name: string; bg: [string, string]; accent: string; text: string }> = {
  plum: { name: "Plum", bg: ["#3b1f4a", "#5a2f6e"], accent: "#ffb38a", text: "#ffffff" },
  rose: { name: "Rose", bg: ["#8a2846", "#c2456b"], accent: "#ffd6a5", text: "#ffffff" },
  ocean: { name: "Ocean", bg: ["#0f3b57", "#1d6a8a"], accent: "#9be7e1", text: "#ffffff" },
  forest: { name: "Forest", bg: ["#1f3d2b", "#2f6a45"], accent: "#f5d58b", text: "#ffffff" },
  sunset: { name: "Sunset", bg: ["#b2453c", "#ec8b4f"], accent: "#fff1c9", text: "#ffffff" },
  midnight: { name: "Midnight", bg: ["#111326", "#2a2d52"], accent: "#c7b8ff", text: "#ffffff" },
};
export const themeFor = (key: string | null | undefined) => {
  const k = key && THEMES[key] ? key : "plum";
  return { key: k, ...THEMES[k] };
};

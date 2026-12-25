import type { ChatCart } from "@twiggy/contracts";
const periods = [
  [5, "Breakfast", /idli|dosa|upma|poha|paratha|uttapam/i],
  [11, "Lunch", /thali|rice|biryani|dal|curry|rajma/i],
  [15, "Snacks", /chaat|samosa|roll|tikka|vada|puri/i],
  [19, "Dinner", /biryani|curry|paneer|noodles|masala/i],
  [23, "Late night", /soup|idli|khichdi|salad|roll/i],
] as const;
export function meal(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Kolkata",
    }).format(now),
  );
  const [, title, pattern] =
    periods.findLast(([start]) => hour >= start) ?? periods[4];
  return {
    title,
    score(
      d: {
        id: string;
        name: string;
        rating: number;
        eta_minutes: number;
        price: number;
      },
      cuisine: string,
      past?: ChatCart | null,
    ) {
      const favorite = past?.lines.some((l) => l.id === d.id);
      const familiar = cuisine === past?.restaurant?.cuisine;
      const fit = pattern.test(d.name);
      return {
        score:
          d.rating +
          (fit ? 2 : 0) +
          (favorite ? 2 : familiar ? 0.7 : 0) -
          d.eta_minutes / (title === "Late night" ? 12 : 40) -
          d.price / 1500,
        reason: favorite
          ? "From your usual"
          : familiar
            ? "You’ve ordered " + cuisine
            : fit
              ? "Good for " + title.toLowerCase()
              : "Rated " + d.rating + "/5",
      };
    },
  };
}

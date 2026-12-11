import type React from "react";

export type SurfaceTheme = "light" | "dark";

export interface LogoHighlightStyle {
  frameStyle: React.CSSProperties;
  imageStyle: React.CSSProperties;
  hoverImageStyle: React.CSSProperties;
  badgeStyle: React.CSSProperties;
}

export function getLogoContrastHighlight(
  theme: SurfaceTheme,
  options?: { elevated?: boolean; hoverScale?: number }
): LogoHighlightStyle {
  const elevated = options?.elevated ?? false;
  const hoverScale = options?.hoverScale ?? 1.05;

  if (theme === "dark") {
    return {
      frameStyle: {
        borderColor: elevated
          ? "rgba(243, 210, 122, 0.72)"
          : "rgba(212, 175, 55, 0.45)",
        background:
          "radial-gradient(circle at 50% 15%, rgba(243, 210, 122, 0.16), rgba(37, 99, 235, 0.08) 55%, rgba(15, 23, 42, 0.65) 100%)",
        boxShadow: elevated
          ? "0 0 0 1px rgba(243, 210, 122, 0.28), 0 14px 36px -8px rgba(212, 175, 55, 0.28), 0 10px 24px -10px rgba(37, 99, 235, 0.45)"
          : "0 0 0 1px rgba(212, 175, 55, 0.16), 0 8px 24px -10px rgba(16, 185, 129, 0.22)",
      },
      imageStyle: {
        filter: elevated
          ? "contrast(1.06) brightness(1.04) drop-shadow(0 4px 12px rgba(243, 210, 122, 0.22))"
          : "contrast(1.04) brightness(1.02) drop-shadow(0 2px 8px rgba(37, 99, 235, 0.25))",
        transform: "scale(1)",
      },
      hoverImageStyle: {
        filter: elevated
          ? "contrast(1.08) brightness(1.06) drop-shadow(0 8px 18px rgba(243, 210, 122, 0.34))"
          : "contrast(1.06) brightness(1.04) drop-shadow(0 6px 14px rgba(37, 99, 235, 0.32))",
        transform: `scale(${hoverScale})`,
      },
      badgeStyle: {
        color: "#F3D27A",
      },
    };
  }

  return {
    frameStyle: {
      borderColor: elevated
        ? "rgba(184, 146, 42, 0.7)"
        : "rgba(212, 175, 55, 0.48)",
      background:
        "radial-gradient(circle at 50% 15%, rgba(212, 175, 55, 0.14), rgba(124, 58, 237, 0.05) 60%, rgba(255, 255, 255, 0.9) 100%)",
      boxShadow: elevated
        ? "0 0 0 1px rgba(184, 146, 42, 0.22), 0 14px 32px -10px rgba(37, 99, 235, 0.22), 0 8px 20px -12px rgba(16, 185, 129, 0.25)"
        : "0 0 0 1px rgba(212, 175, 55, 0.14), 0 8px 20px -12px rgba(37, 99, 235, 0.16)",
    },
    imageStyle: {
      filter: elevated
        ? "contrast(1.08) saturate(1.06) drop-shadow(0 4px 10px rgba(37, 99, 235, 0.16))"
        : "contrast(1.05) saturate(1.04) drop-shadow(0 2px 6px rgba(15, 23, 42, 0.1))",
      transform: "scale(1)",
    },
    hoverImageStyle: {
      filter: elevated
        ? "contrast(1.1) saturate(1.08) drop-shadow(0 8px 16px rgba(37, 99, 235, 0.24))"
        : "contrast(1.07) saturate(1.06) drop-shadow(0 6px 12px rgba(15, 23, 42, 0.16))",
      transform: `scale(${hoverScale})`,
    },
    badgeStyle: {
      color: "#9A7418",
    },
  };
}

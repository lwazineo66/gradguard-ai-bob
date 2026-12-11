"use client";

import { getLogoContrastHighlight, type SurfaceTheme } from "../lib/logoContrast";

interface GradGuardLogoProps {
  theme?: SurfaceTheme;
  size?: number;
  elevated?: boolean;
  showTitle?: boolean;
  showTagline?: boolean;
}

export function GradGuardLogo({
  theme = "dark",
  size = 144,
  elevated = false,
  showTitle = false,
  showTagline = false,
}: GradGuardLogoProps) {
  const highlight = getLogoContrastHighlight(theme, { elevated });

  return (
    <div
      className={`flex items-center justify-center ${
        showTitle ? "w-fit gap-3 text-left" : "w-fit flex-col text-center"
      }`}
    >
      <img
        src="/images/gradguard-logo-1.png"
        alt="GradGuard AI monogram crest"
        width={size}
        height={size}
        style={highlight.imageStyle}
        className="block select-none object-contain transition-all duration-200 hover:-translate-y-0.5"
      />

      {showTitle && (
        <div className="whitespace-nowrap bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981] bg-clip-text text-lg font-extrabold tracking-tight text-transparent">
          GradGuard AI
        </div>
      )}

      {showTagline && (
        <p
          style={highlight.badgeStyle}
          className="mt-1 text-[28px] font-medium tracking-wide"
        >
          Graduate on Time, Every Time.
        </p>
      )}
    </div>
  );
}


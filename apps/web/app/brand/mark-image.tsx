import { ImageResponse } from "next/og";

/**
 * The Vantage mark as a PNG (public/icon.svg, drawn again here). iOS ignores an SVG home-screen
 * icon and email clients do not show SVG at all, so both need a bitmap.
 *
 * `tile`: the mark on its warm paper square, edge to edge — iOS and Android round the corners
 * themselves. `rounded`: the same tile with its own corners, for an email header.
 */
export function markImage(size: number, shape: "tile" | "rounded" = "tile"): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f7f6f2",
          borderRadius: shape === "rounded" ? Math.round(size * 0.22) : 0,
        }}
      >
        <svg width={Math.round(size * 0.68)} height={Math.round(size * 0.68)} viewBox="0 0 512 512">
          <path d="M86 92h52l118 236L374 92h52L256 420z" fill="#14243a" />
          <path d="M86 188h52l118 140-28 55zM86 282h52l90 101-28 55z" fill="#1457d9" />
          <rect x="232" y="304" width="48" height="48" fill="#1457d9" />
        </svg>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: { "cache-control": "public, max-age=86400, s-maxage=604800, immutable" },
    },
  );
}

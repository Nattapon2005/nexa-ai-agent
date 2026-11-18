import { ImageResponse } from "next/og";

export const runtime = "edge";
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "16px",
          background: "linear-gradient(135deg, #b2ff5a 0%, #10b981 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#06120b",
          fontSize: "38px",
          fontWeight: 900,
          fontFamily: "sans-serif",
        }}
      >
        N
      </div>
    ),
    { ...size },
  );
}

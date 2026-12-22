import { ImageResponse } from "next/og";

export const alt = "Routy: one endpoint, the right model, every time.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#000",
          backgroundImage:
            "radial-gradient(circle at 85% 20%, rgba(41,131,94,0.35), transparent 45%), linear-gradient(rgba(139,187,145,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(139,187,145,0.07) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 40px 40px, 40px 40px",
          color: "#F5F7F5",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width={48} height={48} viewBox="0 0 256 256">
            <path fill="#8BBB91" d="M112 32 A80 80 0 0 0 112 192 Z M144 64 A80 80 0 0 1 144 224 Z" />
          </svg>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: -2 }}>routy</div>
          <div style={{ marginLeft: 24, fontSize: 18, color: "#84938D", letterSpacing: 3, textTransform: "uppercase" }}>
            LLM spend audit for startups
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 84, fontWeight: 800, letterSpacing: -4, lineHeight: 1.02 }}>
          <span>Cut your LLM bill.</span>
          <span style={{ color: "#8BBB91" }}>Keep the quality.</span>
          <span>Prove it first.</span>
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#84938D" }}>
          Measured on your traffic · Runs in your environment · No prompt storage
        </div>
      </div>
    ),
    size,
  );
}

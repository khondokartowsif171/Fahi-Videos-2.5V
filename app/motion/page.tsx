import type { Metadata } from "next";
import { Hind_Siliguri } from "next/font/google";
import MotionPlayer from "../../components/motion/MotionPlayer";

const hind = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Fahi Motion — AI Motion Video Studio (Free, Open, in your browser)",
  description:
    "Claude or any MCP client writes a tiny JSON spec; Fahi Motion renders a Bangla/English motion-graphics video right in your browser. No server render, no GPU, Apache-2.0.",
  alternates: { canonical: "https://fahi-videos.auraajenticai.cloud/motion" },
};

export default function MotionPage() {
  // canvas needs a real font-family string, not a CSS class
  const family = `${hind.style.fontFamily}, "Noto Sans Bengali", system-ui, sans-serif`;
  return (
    <div className={hind.className}>
      <MotionPlayer fontFamily={family} />
    </div>
  );
}

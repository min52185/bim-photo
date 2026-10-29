import { ImageResponse } from "next/og";
import { Mark } from "./icon";

// 아이폰 홈 화면 아이콘 (W-16)
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<Mark size={180} />, size);
}

import { markImage } from "../mark-image";

/** The logo at the top of every Vantage email (shown at 44px; drawn at 2× for sharp screens). */
export function GET() {
  return markImage(88, "rounded");
}

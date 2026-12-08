import { markImage } from "../mark-image";

/** The installed app's icon for browsers that want a bitmap beside the SVG. */
export function GET() {
  return markImage(512);
}

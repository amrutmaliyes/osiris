// The same icon fonts and glyph maps mobile renders through @expo/vector-icons,
// so every glyph is identical: <FontAwesome name="home" size={24} color=… />.
import faFont from "@/assets/icons/FontAwesome.ttf";
import fa5SolidFont from "@/assets/icons/FontAwesome5_Solid.ttf";
import fa5RegularFont from "@/assets/icons/FontAwesome5_Regular.ttf";
import ionFont from "@/assets/icons/Ionicons.ttf";
import mciFont from "@/assets/icons/MaterialCommunityIcons.ttf";
import miFont from "@/assets/icons/MaterialIcons.ttf";
import faMap from "@/assets/icons/FontAwesome.json";
import fa5Map from "@/assets/icons/FontAwesome5Free.json";
import ionMap from "@/assets/icons/Ionicons.json";
import mciMap from "@/assets/icons/MaterialCommunityIcons.json";
import miMap from "@/assets/icons/MaterialIcons.json";

const style = document.createElement("style");
style.textContent = [
  ["VI-FontAwesome", faFont, 400], ["VI-FA5", fa5SolidFont, 900], ["VI-FA5", fa5RegularFont, 400],
  ["VI-Ionicons", ionFont, 400], ["VI-MaterialIcons", miFont, 400],
  ["VI-MaterialCommunityIcons", mciFont, 400],
].map(([family, src, weight]) => `@font-face{font-family:"${family}";src:url(${src}) format("truetype");font-weight:${weight};font-display:block}`).join("");
document.head.appendChild(style);

type IconProps = { name: string; size?: number; color?: string; style?: React.CSSProperties; label?: string };

// top/bottom: the font's glyph bounds in em. Android makes the icon's box from them, each rounded up.
const make = (family: string, map: Record<string, number>, top: number, bottom: number) =>
  function VectorIcon({ name, size = 12, color, style, label, solid }: IconProps & { solid?: boolean }) {
    const code = map[name];
    return (
      <span role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
        style={{ fontFamily: family, fontSize: size, lineHeight: `${Math.ceil(top * size) + Math.ceil(bottom * size)}px`, color, fontWeight: solid ? 900 : 400,
          fontStyle: "normal", display: "inline-block", userSelect: "none", ...style }}>
        {code ? String.fromCodePoint(code) : "?"}
      </span>
    );
  };

export const FontAwesome = make("VI-FontAwesome", faMap, 0.8571, 0.1429);
export const FontAwesome5 = make("VI-FA5", fa5Map, 0.9004, 0.1484);
export const Ionicons = make("VI-Ionicons", ionMap, 1.006, 0.006);
export const MaterialCommunityIcons = make("VI-MaterialCommunityIcons", mciMap, 0.8848, 0.1289);
export const MaterialIcon = make("VI-MaterialIcons", miMap, 1.0059, 0.0059);
export const MaterialIcons = MaterialIcon;

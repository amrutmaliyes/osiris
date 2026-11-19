// The same icon fonts and glyph maps mobile renders through @expo/vector-icons,
// so every glyph is identical: <FontAwesome name="home" size={24} color=… />.
import faFont from "@/assets/icons/FontAwesome.ttf";
import fa5SolidFont from "@/assets/icons/FontAwesome5_Solid.ttf";
import fa5RegularFont from "@/assets/icons/FontAwesome5_Regular.ttf";
import ionFont from "@/assets/icons/Ionicons.ttf";
import miFont from "@/assets/icons/MaterialIcons.ttf";
import faMap from "@/assets/icons/FontAwesome.json";
import fa5Map from "@/assets/icons/FontAwesome5Free.json";
import ionMap from "@/assets/icons/Ionicons.json";
import miMap from "@/assets/icons/MaterialIcons.json";

const style = document.createElement("style");
style.textContent = [
  ["VI-FontAwesome", faFont, 400], ["VI-FA5", fa5SolidFont, 900], ["VI-FA5", fa5RegularFont, 400],
  ["VI-Ionicons", ionFont, 400], ["VI-MaterialIcons", miFont, 400],
].map(([family, src, weight]) => `@font-face{font-family:"${family}";src:url(${src}) format("truetype");font-weight:${weight};font-display:block}`).join("");
document.head.appendChild(style);

type IconProps = { name: string; size?: number; color?: string; style?: React.CSSProperties; label?: string };

const make = (family: string, map: Record<string, number>, weight = 400) =>
  function VectorIcon({ name, size = 12, color, style, label, solid }: IconProps & { solid?: boolean }) {
    const code = map[name];
    return (
      <span role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
        style={{ fontFamily: family, fontSize: size, lineHeight: 1, color, fontWeight: solid ? 900 : weight,
          fontStyle: "normal", display: "inline-block", userSelect: "none", ...style }}>
        {code ? String.fromCodePoint(code) : "?"}
      </span>
    );
  };

export const FontAwesome = make("VI-FontAwesome", faMap);
export const FontAwesome5 = make("VI-FA5", fa5Map);
export const Ionicons = make("VI-Ionicons", ionMap);
export const MaterialIcon = make("VI-MaterialIcons", miMap);
export const MaterialIcons = MaterialIcon;

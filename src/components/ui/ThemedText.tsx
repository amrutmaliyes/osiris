// Port of mobile components/ui/ThemedText.tsx.
import React from "react";
import { useAppTheme } from "@/contexts/ThemeContext";

export type ThemedTextType =
  | "default" | "title" | "defaultSemiBold" | "subtitle" | "link" | "heading1" | "heading2"
  | "heading3" | "body" | "bodyBold" | "caption" | "button";

const TYPE_MAP = {
  default: "body", defaultSemiBold: "bodyBold", title: "heading1", subtitle: "heading2", link: "body",
  heading1: "heading1", heading2: "heading2", heading3: "heading3", body: "body", bodyBold: "bodyBold",
  caption: "caption", button: "button",
} as const;

export function ThemedText({ type = "default", color, lightColor, darkColor, style, numberOfLines, as = "p", children, ...rest }: {
  type?: ThemedTextType; color?: string; lightColor?: string; darkColor?: string; style?: React.CSSProperties;
  numberOfLines?: number; as?: "p" | "span" | "h1" | "h2" | "h3"; children?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "style" | "color">) {
  const theme = useAppTheme();
  const c = color || (theme.isDark ? darkColor : lightColor);
  const base = theme.typography[TYPE_MAP[type]];
  const clamp: React.CSSProperties = numberOfLines
    ? numberOfLines === 1
      ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }
      : { display: "-webkit-box", WebkitLineClamp: numberOfLines, WebkitBoxOrient: "vertical", overflow: "hidden" }
    : {};
  const Tag = as;
  return (
    <Tag style={{
      ...base, color: c || (type === "link" ? theme.colors.primary : type === "button" ? base.color : theme.colors.text),
      ...(type === "link" ? { textDecoration: "underline" } : {}), ...clamp, ...style,
    }} {...rest}>{children}</Tag>
  );
}

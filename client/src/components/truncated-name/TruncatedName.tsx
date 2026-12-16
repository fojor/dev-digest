/* TruncatedName — one-line ellipsis text. When it overflows, the full text is
   available on hover (native title) and on keyboard focus (tooltip), because a
   native title never shows on focus. Presentational: no i18n, text comes in as a prop. */
"use client";

import React from "react";
import { isOverflowing } from "./helpers";

const WRAP: React.CSSProperties = {
  position: "relative",
  display: "inline-block",
  minWidth: 0,
  maxWidth: "100%",
  verticalAlign: "bottom",
};

const TEXT: React.CSSProperties = {
  display: "block",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const TIP: React.CSSProperties = {
  position: "absolute",
  top: "100%",
  left: 0,
  zIndex: 20,
  marginTop: 4,
  padding: "4px 8px",
  borderRadius: 4,
  background: "var(--bg-elevated, #222)",
  color: "var(--fg, #fff)",
  border: "1px solid var(--border, #444)",
  whiteSpace: "normal",
  maxWidth: 360,
  fontSize: 12,
  pointerEvents: "none",
};

export function TruncatedName({
  text,
  style,
}: {
  text: string;
  style?: React.CSSProperties;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const tipId = React.useId();
  const [truncated, setTruncated] = React.useState(false);
  const [focused, setFocused] = React.useState(false);

  React.useLayoutEffect(() => {
    setTruncated(isOverflowing(ref.current));
  }, [text]);

  return (
    <span style={WRAP}>
      <span
        ref={ref}
        style={{ ...TEXT, ...style }}
        title={truncated ? text : undefined}
        tabIndex={truncated ? 0 : undefined}
        aria-describedby={truncated && focused ? tipId : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {text}
      </span>
      {truncated && focused && (
        <span role="tooltip" id={tipId} style={TIP}>
          {text}
        </span>
      )}
    </span>
  );
}

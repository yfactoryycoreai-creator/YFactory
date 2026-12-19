/*
 * Source and license: Original by UI Moments · MIT
 * Copyright (c) 2026 guanmo-ai
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import type { CSSProperties } from "react";
import "./activity-loaders.css";

export type ActivityLoaderProps = {
  size?: number;
  color?: string;
  speed?: number;
  className?: string;
  label?: string;
};

type LoaderCSSProperties = CSSProperties & {
  "--size"?: string;
  "--speed"?: string;
};

/**
 * Orbit Pair loader — primary indicator for AI Thinking, Reasoning, and Live Stream activity.
 */
export function OrbitPairLoader({
  size = 18,
  color = "currentColor",
  speed = 1.4,
  className = "",
  label,
}: ActivityLoaderProps) {
  const style: LoaderCSSProperties = {
    "--size": `${size}px`,
    "--speed": `${speed}s`,
    color,
  };
  const a11yProps = label
    ? { role: "status" as const, "aria-label": label }
    : { "aria-hidden": true as const };

  return (
    <span
      className={className ? `um-orbit-pair ${className}` : "um-orbit-pair"}
      style={style}
      {...a11yProps}
    >
      <span className="path" aria-hidden="true" />
      <span className="star star-a" aria-hidden="true" />
      <span className="star star-b" aria-hidden="true" />
    </span>
  );
}

/**
 * Broken Ring loader — primary indicator for Web Search (YSearch), Page Reading,
 * MCP Tools, App/Video Building, and Screen Loading.
 */
export function BrokenRingLoader({
  size = 18,
  color = "currentColor",
  speed = 1.3,
  className = "",
  label,
}: ActivityLoaderProps) {
  const style: LoaderCSSProperties = {
    "--size": `${size}px`,
    "--speed": `${speed}s`,
    color,
  };
  const a11yProps = label
    ? { role: "status" as const, "aria-label": label }
    : { "aria-hidden": true as const };

  return (
    <span
      className={className ? `um-gap-ring ${className}` : "um-gap-ring"}
      style={style}
      {...a11yProps}
    >
      <span className="ring" aria-hidden="true" />
    </span>
  );
}

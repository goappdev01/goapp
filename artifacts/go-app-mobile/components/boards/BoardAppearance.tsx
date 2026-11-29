import React, { useContext, useEffect, useState } from "react";
import { Image, StyleSheet, View, type ImageStyle, type StyleProp } from "react-native";
import Svg, { Path, Rect, Circle, Defs, Pattern } from "react-native-svg";
import type { BoardDocument } from "@workspace/api-zod";
import type { BoardsStore } from "@/lib/goBoardsStore";
export const BoardApi = React.createContext<BoardsStore["request"] | null>(null);
/** Signed URLs are short lived display state; only the private object reference is persisted. */
export function BoardImage({ value, style }: { value: string | null | undefined; style: StyleProp<ImageStyle> }) {
  const request = useContext(BoardApi), [resolved, setResolved] = useState<{ ref: string; url: string } | null>(null);
  useEffect(() => {
    let active = true; setResolved(null);
    const resolve=()=>{if (value?.startsWith("go-board-media:") && request) void request<{ url: string }>(`/media?path=${encodeURIComponent(value.slice(15))}`)
      .then(result => { if (active && /^https:\/\//.test(result.url)) setResolved({ ref: value, url: result.url }); }).catch(() => {});};
    resolve();const timer=setInterval(resolve,240000);
    return () => { active = false; clearInterval(timer); };
  }, [value, request]);
  const uri = value?.startsWith("data:image/") ? value : resolved && resolved.ref === value ? resolved.url : null;
  return uri ? <Image accessibilityIgnoresInvertColors source={{ uri }} resizeMode="cover" style={style} /> : null;
}
/** Original GO vector patterns. No external images, downloads, licensed stock or paid generation. */
export function BoardBackdrop({ board }: { board: BoardDocument }) {
  const theme = board.background?.theme || "go";
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" opacity={0.13}><Defs><Pattern id="board-theme" width={110} height={100} patternUnits="userSpaceOnUse">
      {theme === "community" || theme === "spaces" ? <><Path d="M10 55L35 30L60 55V86H10ZM68 30L86 12L104 30V62H68Z" stroke="#9ecedb" fill="none" strokeWidth={2} /><Rect x={28} y={67} width={12} height={19} fill="#9ecedb" /></>
        : theme === "planning" ? <><Rect x={12} y={16} width={86} height={68} rx={10} stroke="#b9a9ef" fill="none" /><Path d="M36 16V84M68 16V84M12 39H98" stroke="#b9a9ef" /></>
        : theme === "humanity" ? <Path d="M55 76C-12 36 20 4 55 32C90 4 122 36 55 76Z" stroke="#8ed7c8" fill="none" />
        : theme === "economy" ? <Path d="M15 80V52H31V80M44 80V30H60V80M75 80V12H91V80" stroke="#e2c477" fill="none" />
        : <><Circle cx={55} cy={50} r={32} stroke="#88bdde" fill="none" /><Circle cx={55} cy={50} r={12} fill="#88bdde" /><Circle cx={28} cy={31} r={9} fill="#88bdde" /></>}
    </Pattern></Defs><Rect width="100%" height="100%" fill="url(#board-theme)" /></Svg>
    {board.background?.photo && <><BoardImage value={board.background.photo} style={StyleSheet.absoluteFill} /><View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(6,12,23,0.82)" }]} /></>}
  </View>;
}

import React from "react";
import Svg, { Ellipse, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import type { GoVisualSelection } from "@workspace/api-zod";
import type { GoVisualExample } from "@/data/goVisualExamples";
/** Original vector templates; selectable zones always come from the same document. */
export function GoVisualExampleSurface({ example, selection }: { example: GoVisualExample; selection?: GoVisualSelection }) {
  return <Svg width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none">
    <Rect width="1000" height="1000" fill={example.id === "nails" ? "#FFF9F5" : "#DDEFE4"}/>
    {example.id === "nails" ? <>
      {[[30, 20], [520, 20]].map(([x, y], i) => <React.Fragment key={i}>
        <Ellipse cx={x + 230} cy={y + 320} rx="170" ry="100" fill="#EBC8B3"/>
        {[.17, .055, .02, .045, .10].map((dy, finger) => <Rect key={finger} x={x + 20 + finger * 82} y={y + dy * 1000}
          width="62" height={335 - dy * 1000} rx="30" fill="#EBC8B3" stroke="#CAA28D" strokeWidth="3"/>)}
        <Path d={"M " + (x + 150) + " " + (y + 340) + " L " + (x + 145) + " " + (y + 435) + " L " + (x + 320) + " " + (y + 435) + " L " + (x + 315) + " " + (y + 340)} fill="#EBC8B3"/>
      </React.Fragment>)}
      {[[30, 510], [520, 510]].map(([x, y], i) => <React.Fragment key={i}>
        <Ellipse cx={x + 235} cy={y + 270} rx="120" ry="150" fill="#EBC8B3"/>
        <Ellipse cx={x + 225} cy={y + 125} rx="190" ry="80" fill="#EBC8B3"/>
        {[0, 1, 2, 3, 4].map(toe => <Ellipse key={toe} cx={x + 51 + toe * 82} cy={y + 65 + toe * 9} rx="36" ry="42" fill="#EBC8B3" stroke="#CAA28D" strokeWidth="3"/>)}
      </React.Fragment>)}
      {example.document.zones.map(zone => {
        const offers = selection?.zones.find(row => row.zoneId === zone.id)?.offerMembershipIds ?? [];
        const color = offers.includes("offer-color-red") ? "#B31F44" : offers.includes("offer-color-blue") ? "#2E62A8" : "#F1DDD0";
        const length = offers.includes("offer-length-xl") ? 1 : offers.includes("offer-length-long") ? .9 : offers.includes("offer-length-medium") ? .78 : .65;
        const { x, y, width, height } = zone.box, cx = (x + width / 2) * 1000, cy = (y + height / 2) * 1000;
        return <React.Fragment key={zone.id}>
          {offers.includes("offer-shape-square") ? <Rect x={x * 1000} y={y * 1000} width={width * 1000} height={height * length * 1000} rx="10" fill={color}/>
            : <Ellipse cx={cx} cy={cy} rx={width * 450} ry={height * length * 450} fill={color}/>}
          {offers.includes("offer-design-french") && <Line x1={(x + .15 * width) * 1000} y1={(y + .2 * height) * 1000}
            x2={(x + .85 * width) * 1000} y2={(y + .2 * height) * 1000} stroke="#FFFFFF" strokeWidth="6"/>}
          {offers.includes("offer-design-dots") && <Ellipse cx={cx} cy={cy} rx="5" ry="5" fill="#FFFFFF"/>}
          {offers.includes("offer-extra-gem") && <Ellipse cx={cx} cy={cy - 8} rx="7" ry="7" fill="#E7C15F"/>}
        </React.Fragment>;
      })}
    </> : example.document.zones.map(zone => { const { x, y, width, height } = zone.box;
      return <React.Fragment key={zone.id}>
        <Rect x={x * 1000} y={y * 1000} width={width * 1000} height={height * 1000} fill="#237D96" stroke="#FFFFFF" strokeWidth="5"/>
        <Line x1={(x + width / 2) * 1000} y1={y * 1000} x2={(x + width / 2) * 1000} y2={(y + height) * 1000} stroke="#FFFFFF" strokeWidth="3"/>
        <Line x1={x * 1000} y1={(y + height / 2) * 1000} x2={(x + width) * 1000} y2={(y + height / 2) * 1000} stroke="#FFFFFF" strokeWidth="6"/>
        <SvgText x={(x + width / 2) * 1000} y="930" textAnchor="middle" fontSize="38" fill="#172B4D">{zone.name}</SvgText>
      </React.Fragment>;
    })}
  </Svg>;
}

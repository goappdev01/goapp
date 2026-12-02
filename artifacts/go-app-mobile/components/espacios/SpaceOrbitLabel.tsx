import React, { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { spaceOrbitLabelLines, spaceOrbitLabelFont } from './spaceOrbit';

/** Measures whole words. RN native supplies glyph widths; web uses its actual system font. */
export function SpaceOrbitLabel({ label, diameter }: { label: string; diameter: number }) {
  const lines = spaceOrbitLabelLines(label), base = diameter >= 95 ? 18 : 16;
  const [widths, setWidths] = useState<Record<string, number>>({});
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const context = document.createElement('canvas').getContext('2d'); if (!context) return;
    context.font = `800 ${base}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif`;
    setWidths(Object.fromEntries(lines.map(line => [line, context.measureText(line).width])));
  }, [label, base]);
  const measured = Math.max(0, ...lines.map(line => widths[line] ?? 0));
  const font = measured ? Math.min(base, base * (diameter - 12) / measured) * 0.94 : spaceOrbitLabelFont(diameter, label);
  return <View pointerEvents="none" style={{ width: '100%', alignItems: 'center' }}>
    {lines.map(line => <React.Fragment key={line}>
      {Platform.OS !== 'web' && <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        onTextLayout={event => { const width = event.nativeEvent.lines[0]?.width;
          if (width > 0) setWidths(current => current[line] === width ? current : { ...current, [line]: width }); }}
        style={{ position: 'absolute', left: 0, top: 0, width: 1000, opacity: 0, fontSize: base, fontWeight: '800' }}>{line}</Text>}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
        style={{ width: '100%', color: '#17365f', fontSize: font, lineHeight: Math.ceil(font * 1.15), fontWeight: '800', textAlign: 'center' }}>{line}</Text>
    </React.Fragment>)}
  </View>;
}

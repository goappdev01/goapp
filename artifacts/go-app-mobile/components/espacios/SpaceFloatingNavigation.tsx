import React, { useContext } from "react";
import { View, useWindowDimensions } from "react-native";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { adminModulesNavigationLayout } from "@/components/empresa/AdminModulesFrame";
import { spaceLandingNavInset } from "./spaceOrbit";

type Props = {
  screenKey: string;
  onBack: () => void;
  onExit: () => void;
  backLabel?: string;
  disabled?: boolean;
  protectedBottom?: number;
};

/** The same floating GO navigation pair used by the other modules. */
export function SpaceFloatingNavigation({ screenKey, onBack, onExit,
  backLabel = "Volver al inicio de GO Espacios", disabled = false,
  protectedBottom = 0 }: Props) {
  const { width, height } = useWindowDimensions();
  const handedness = useContext(GoNavigationHand);
  const layout = adminModulesNavigationLayout(width, height);
  const landing = screenKey === "landing";
  return <GoNavigationFloating screenKey={landing ? "go-espacios-landing-floor-v4" : `go-espacios-${screenKey}-upper-v2`} buttonKey="navigation"
    width={layout.navigationWidth} height={layout.navigationHeight}
    protectedBottom={protectedBottom} initialRight={landing ? spaceLandingNavInset(width) : 20}
    {...(landing ? { initialBottom: 0 } : { initialTop: 12 })}
    keyboardResponsive>
    <View style={{ flexDirection: layout.horizontal ? handedness === "left" ? "row-reverse" : "row" : "column", gap: 10 }}>
      <GoCloseButton testID={`space-${screenKey}-back`} level="panel" appearance="light"
        accessibilityLabel={backLabel} onPress={onBack} disabled={disabled} />
      <GoCloseButton testID={`space-${screenKey}-close`} level="container" appearance="light"
        accessibilityLabel="Cerrar GO Espacios" onPress={onExit} disabled={disabled} />
    </View>
  </GoNavigationFloating>;
}

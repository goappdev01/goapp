import React from "react";
import { View, useWindowDimensions } from "react-native";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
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
  const { width } = useWindowDimensions();
  // One GO preference key for the entire module: moving between screens must
  // restore the same pair, including after the app is relaunched.
  return <GoNavigationFloating screenKey="go-espacios-landing-floor-v4" buttonKey="navigation"
    width={64} height={138} vertical
    protectedBottom={protectedBottom} initialRight={spaceLandingNavInset(width)}
    initialBottom={0} keyboardResponsive>
    <View style={{ flexDirection: "column", gap: 10 }}>
      <GoCloseButton testID={`space-${screenKey}-back`} level="panel" appearance="light"
        accessibilityLabel={backLabel} onPress={onBack} disabled={disabled} />
      <GoCloseButton testID={`space-${screenKey}-close`} level="container" appearance="light"
        accessibilityLabel="Cerrar GO Espacios" onPress={onExit} disabled={disabled} />
    </View>
  </GoNavigationFloating>;
}

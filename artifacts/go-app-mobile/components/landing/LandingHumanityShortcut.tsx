import React from "react";
import {View,Text,Image} from "react-native";
import {GoPressable} from "@/components/ui/GoPressable";
export function LandingHumanityShortcut({placement,onPress}:{placement:{x:number;y:number;width:number;height:number;globe:number};onPress:()=>void}){
  return (
        <GoPressable
          testID="landing-humanity-corner" accessibilityRole="button" accessibilityLabel="HUMANITY"
          onPress={onPress}
          style={{
            position: "absolute",
            left: placement.x,
            top: placement.y,
            width: placement.width,
            height: placement.height,
            borderRadius: placement.globe / 2,
            zIndex: 9990,
            shadowColor: "#1d6fa8",
            shadowOpacity: 0.55,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 0 },
            elevation: 12,
            alignItems: "center",
            justifyContent: "flex-start",
            paddingTop: 5,
            overflow: "visible",
          }}
        >
          {/* Glow ring */}
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 2,
              width: placement.globe + 6,
              height: placement.globe + 6,
              borderRadius: (placement.globe + 6) / 2,
              borderWidth: 1.2,
              borderColor: "rgba(80,180,255,0.28)",
            }}
          />
          {/* Cinematic Earth globe — photorealistic satellite image */}
          <View style={{
            width: placement.globe,
            height: placement.globe,
            borderRadius: placement.globe / 2,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: "rgba(100,200,255,0.30)",
          }}>
            <Image
              source={require("../../assets/images/humanity_globe.png")}
              style={{ width: placement.globe, height: placement.globe }}
              resizeMode="cover"
            />
            {/* Atmospheric limb glow */}
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0, left: 0, right: 0, bottom: 0,
                borderRadius: placement.globe / 2,
                borderWidth: Math.round(placement.globe * 0.055),
                borderColor: "rgba(80,180,255,0.22)",
              }}
            />
          </View>
          {/* Label */}
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{
            position: "absolute",
            bottom: 0,
            width: "100%",
            color: "rgba(255,255,255,0.72)",
            fontSize: 9,
            lineHeight: 12,
            fontWeight: "700",
            letterSpacing: 0.4,
            textAlign: "center",
          }}>
            HUMANITY
          </Text>
        </GoPressable>
  );
}

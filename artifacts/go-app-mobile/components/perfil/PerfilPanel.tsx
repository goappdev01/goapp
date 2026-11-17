import {GoCloseButton} from "@/components/ui/GoCloseButton";
import React, { useState, useRef, useEffect } from "react";
import {
  Animated,
  View,
  Text,
  Modal,
  PanResponder,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from "react-native";
import { DraggableFAB } from "../DraggableFAB";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAccountProfile } from "@/hooks/useAccountProfile";
import { useBusinessAccess } from "@/contexts/GoBusinessAccessContext";
import { captureAuthIdentity, isAuthIdentityCurrent } from "@/lib/authSession";
import { onSessionChanged } from "@/lib/sessionEvents";
import { accountCopy } from "@/i18n/account";
import { AccountNotice, AccountRow } from "./AccountRows";
import { AccountPrivacy } from "./AccountPrivacy";
import { AccountSettings } from "./AccountSettings";

// ─── Types ─────────────────────────────────────────────────────────────────────

type SubScreen =
  | "perfil_hub"       // hub de ajustes de perfil (muestra los 5 sub-ítems)
  | "plan"
  | "consumo"
  | "facturacion"
  | "privacidad"
  | "ajustes";

interface PerfilPanelProps {
  visible: boolean;
  onClose: () => void;
  onLogout: () => Promise<void>;
  onOpenEmpresa?: () => void;
  onOpenHistorial?: () => void;
  onSwitchMode?: () => void;
  onResetTutorial?: () => Promise<void>;
  historialAccountScoped?: boolean;
}

// ─── Component ─────────────────────────────────────────────────────────────────

export function PerfilPanel({ visible, onClose, onLogout, onOpenEmpresa, onOpenHistorial, onSwitchMode, onResetTutorial, historialAccountScoped = false }: PerfilPanelProps) {
  const insets = useSafeAreaInsets();
  const { lang, t } = useLanguage();
  const copy = accountCopy[lang];
  const { profile, status, retry } = useAccountProfile(visible);
  const businessAccess = useBusinessAccess();
  const linkedBusiness = profile && !businessAccess.loading && !businessAccess.error
    && businessAccess.snapshot?.userId === profile.userId ? businessAccess.snapshot : null;
  const companyAllowed = !!linkedBusiness && businessAccess.allowed;
  const businessAccessRef = useRef(businessAccess);
  businessAccessRef.current = businessAccess;
  const navigationRevision = useRef(0);
  useEffect(() => {
    const unsubscribe = onSessionChanged(() => { navigationRevision.current++; setSubScreen(null); });
    return () => { navigationRevision.current++; unsubscribe(); };
  }, []);
  const navigate = async (action?: () => void, company = false) => {
    if (!action || !profile || company && !companyAllowed) return;
    const request = ++navigationRevision.current;
    try {
      const identity = await captureAuthIdentity();
      if (!identity || identity.userId !== profile.userId || !await isAuthIdentityCurrent(identity)
        || request !== navigationRevision.current) return;
      onClose();
      setTimeout(() => {
        void isAuthIdentityCurrent(identity).then(current => {
          const access = businessAccessRef.current;
          if (current && request === navigationRevision.current && (!company || access.allowed
            && !access.loading && access.snapshot?.userId === identity.userId)) action();
        }).catch(() => {});
      }, 180);
    } catch { retry(); }
  };
  const [subScreen, setSubScreen] = useState<SubScreen | null>(null);

  useEffect(() => {
    if (!visible) setSubScreen(null);
  }, [visible]);

  const subScreenRef = useRef(subScreen);
  const onCloseRef   = useRef(onClose);
  subScreenRef.current = subScreen;
  onCloseRef.current   = onClose;

  const screenW = Dimensions.get("window").width;

  // Long-press guard + edge glow — cierre deliberado, evita cierres accidentales
  const longPressArmedRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const edgeChargeAnim    = useRef(new Animated.Value(0)).current;
  const edgeArmedAnim     = useRef(new Animated.Value(0)).current;

  const _resetEdge = () => {
    edgeChargeAnim.stopAnimation();
    Animated.timing(edgeChargeAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start();
    Animated.timing(edgeArmedAnim,  { toValue: 0, duration: 200, useNativeDriver: true }).start();
  };
  const _cancelLP = () => {
    longPressArmedRef.current = false;
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    _resetEdge();
  };

  const rightSwipePan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (e) => {
        if (e.nativeEvent.pageX >= screenW * 0.75) {
          longPressArmedRef.current = false;
          if (longPressTimerRef.current !== null) clearTimeout(longPressTimerRef.current);
          edgeChargeAnim.stopAnimation();
          Animated.timing(edgeChargeAnim, { toValue: 1, duration: 700, useNativeDriver: true }).start();
          longPressTimerRef.current = setTimeout(() => {
            longPressArmedRef.current = true;
            longPressTimerRef.current = null;
            Animated.spring(edgeArmedAnim, { toValue: 1, useNativeDriver: true }).start();
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          }, 700);
        } else {
          _cancelLP();
        }
        return false;
      },
      onMoveShouldSetPanResponderCapture: (e, g) => {
        if (!longPressArmedRef.current) {
          if (Math.abs(g.dy) > 15 || Math.abs(g.dx) > 15) _cancelLP();
          return false;
        }
        if (Math.abs(g.dy) <= 20 || Math.abs(g.dy) <= Math.abs(g.dx)) return false;
        return e.nativeEvent.pageX >= screenW * 0.75;
      },
      onPanResponderRelease: (_e, g) => {
        _cancelLP();
        if (g.dy > 120) {
          if (subScreenRef.current !== null) setSubScreen(null);
          else onCloseRef.current();
        } else if (g.dy > 60 && subScreenRef.current !== null) {
          setSubScreen(null);
        }
      },
      onPanResponderTerminate: () => { _cancelLP(); },
    }),
  ).current;

  const fabBottom       = insets.bottom + 24;
  const dockPadBottom   = fabBottom + 68;

  const subScreenTitle: Record<SubScreen, string> = {
    perfil_hub:  t("account_profile"),
    plan:        t("account_plan"),
    consumo:     t("account_usage"),
    facturacion: t("account_billing"),
    privacidad:  t("account_privacy"),
    ajustes:     t("account_settings_label"),
  };

  // ─── Hub menu items (visible inside perfil_hub sub-screen) ─────────────────

  const hubItems = ([
    { icon: "credit-card", label: t("account_plan"),           sub: copy.unavailable, color: "#C4883A", screen: "plan"        },
    { icon: "bar-chart-2", label: t("account_usage"),          sub: copy.noData,      color: "#4A80BD", screen: "consumo"     },
    { icon: "file-text",   label: t("account_billing"),        sub: copy.unavailable, color: "#3D9A84", screen: "facturacion" },
    { icon: "shield",      label: t("account_privacy"),        sub: copy.unavailable, color: "#7C69BE", screen: "privacidad"  },
    { icon: "settings",    label: t("account_settings_label"), sub: t("notifications_language"), color: "#8A9BB5", screen: "ajustes"     },
  ] as Array<{ icon: keyof typeof Feather.glyphMap; label: string; sub: string; color: string; screen: SubScreen }>);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => subScreen ? setSubScreen(subScreen === "perfil_hub" ? null : "perfil_hub") : onClose()}
    >
      <View style={[s.root, { paddingTop: insets.top }]} {...rightSwipePan.panHandlers}>

        {/* Zona de cierre — brillo derecho durante long-press */}
        <Animated.View pointerEvents="none" style={{
          position: "absolute", right: 0, top: 0, bottom: 0, width: 72,
          opacity: edgeChargeAnim,
        }}>
          <LinearGradient
            colors={["transparent", "rgba(74,128,189,0.38)"]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
        <Animated.View pointerEvents="none" style={{
          position: "absolute", right: 14, top: 0, bottom: 0,
          alignItems: "center", justifyContent: "center",
          opacity: edgeArmedAnim, transform: [{ scale: edgeArmedAnim }],
        }}>
          <View style={{ width: 36, height: 36, borderRadius: 18,
            backgroundColor: "#4A80BD", borderWidth: 2.5, borderColor: "#fff",
            alignItems: "center", justifyContent: "center",
            shadowColor: "#4A80BD", shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
          }}>
            <Feather name="chevron-down" size={16} color="#fff" />
          </View>
        </Animated.View>

        {/* ── Handle pill ──────────────────────────────────────────── */}
        <View style={s.handleZone}>
          <View style={s.handlePill} />
        </View>

        {/* ══════════════════════════════════════════════════════════
            HOME — TESO: identidad arriba · acción abajo
            ══════════════════════════════════════════════════════════ */}
        {!subScreen && (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: dockPadBottom }}>
            <View style={s.topIdent}>
              <View style={s.goPill}><Text style={s.goPillTxt}>GO</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.identName}>{profile?.name ?? copy.unavailable}</Text>
                <Text style={s.identPlan}>{copy.plan}: {copy.unavailable}</Text>
                <Text style={s.identPlan}>{status === "verified" ? copy.verified : status === "checking" ? copy.checking
                  : status === "signed-out" ? copy.signedOut : copy.unavailable}</Text>
              </View>
            </View>
            <View style={s.empresaBar}>
              <Feather name="briefcase" size={12} color="#6B7280" />
              <Text style={[s.empresaBarTxt, { flex: 1 }]}>{copy.company}: {companyAllowed ? linkedBusiness?.business?.name
                : linkedBusiness?.status === "sin_empresa" ? copy.noCompany : copy.unavailable}</Text>
            </View>
            <View style={{ flex: 1, minHeight: 16 }} />
            <View style={s.dock}>
              {status === "unavailable" && <AccountRow icon="refresh-cw" title={copy.retry} detail={copy.signedOut} onPress={retry} />}
              <AccountRow icon="user" title={copy.profile} detail={copy.profileSub} onPress={() => setSubScreen("perfil_hub")} />
              <AccountRow icon="shopping-bag" title={copy.orders}
                detail={historialAccountScoped && profile && onOpenHistorial ? copy.ordersSub : copy.ordersUnavailable}
                onPress={historialAccountScoped && profile && onOpenHistorial ? () => { void navigate(onOpenHistorial); } : undefined} />
              <AccountRow icon="briefcase" title={copy.myCompany}
                detail={companyAllowed && onOpenEmpresa ? copy.companySub : copy.companyUnavailable}
                onPress={companyAllowed && onOpenEmpresa ? () => { void navigate(onOpenEmpresa, true); } : undefined} />
              <AccountRow icon="refresh-cw" title={copy.switch}
                detail={profile && onSwitchMode ? copy.switchSub : copy.switchUnavailable}
                onPress={profile && onSwitchMode ? () => { void navigate(onSwitchMode); } : undefined} />
              <View style={s.dockDivider} />
              <TouchableOpacity onPress={onLogout} accessibilityRole="button" activeOpacity={0.75} style={s.signOutBtn}>
                <Feather name="log-out" size={14} color="#C25A5A" />
                <Text style={s.signOutTxt}>{t("sign_out")}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}

        {/* ══════════════════════════════════════════════════════════
            SUB-SCREENS
            ══════════════════════════════════════════════════════════ */}
        {subScreen && (
          <>
            {/* Sub-screen header */}
            <View style={s.subHeader}>
              <TouchableOpacity
                onPress={() => setSubScreen(subScreen === "perfil_hub" ? null : "perfil_hub")}
                accessibilityRole="button"
                accessibilityLabel={lang === "en" ? "Back" : "Volver"}
                style={s.backBtn}
              >
                <Feather name="chevron-left" size={18} color="#6B7280" />
              </TouchableOpacity>
              <Text style={s.subTitle}>{subScreenTitle[subScreen]}</Text>
              <View style={{ width: 44 }} />
            </View>

            <ScrollView
              style={s.scroll}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: fabBottom + (subScreen!==null?152:80) }}
            >

              {/* ── HUB: lista de sub-opciones de perfil ── */}
              {subScreen === "perfil_hub" && (
                <>
                  {hubItems.map((item) => (
                    <TouchableOpacity
                      key={item.screen}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      onPress={() => setSubScreen(item.screen)}
                      style={s.menuRow}
                    >
                      <View style={[s.menuIcon, { backgroundColor: item.color + "15" }]}>
                        <Feather name={item.icon} size={16} color={item.color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.menuLabel}>{item.label}</Text>
                        <Text style={s.menuSub}>{item.sub}</Text>
                      </View>
                      <Feather name="chevron-right" size={15} color="#D1D5DB" />
                    </TouchableOpacity>
                  ))}
                </>
              )}

              {subScreen === "plan" && <AccountNotice title={copy.plan + ": " + copy.unavailable} detail={copy.planDetail} />}
              {subScreen === "consumo" && <AccountNotice title={copy.noData} detail={copy.usageDetail} />}
              {subScreen === "facturacion" && <AccountNotice title={copy.unavailable} detail={copy.billingDetail} />}
              {subScreen === "privacidad" && <AccountPrivacy key={profile?.userId ?? "unavailable"} userId={profile?.userId ?? null} />}
              {subScreen === "ajustes" && <AccountSettings key={profile?.userId ?? "unavailable"} profile={profile} onResetTutorial={onResetTutorial} />}

            </ScrollView>
          </>
        )}

        {/* ── FABs flotantes ──────────────────────────────────────── */}
        <DraggableFAB navigation screenKey="perfil"
          buttonKey="main"
          initialRight={20}
          initialBottom={fabBottom}
          maxH={subScreen!==null?138:64} buttonWidth={64}>
          {subScreen !== null && (
            <GoCloseButton level="panel" activeOpacity={0.8} onPress={() => setSubScreen(
                subScreen === "perfil_hub" ? null : "perfil_hub"
              )} hitSlop={8} accessibilityLabel={lang === "en" ? "Back" : "Volver"} style={s.fabBtn}/>
          )}
          <GoCloseButton level="container" activeOpacity={0.8} onPress={onClose} hitSlop={8} accessibilityLabel={lang === "en" ? "Close My profile" : "Cerrar Mi perfil"} style={s.fabBtn}/>
        </DraggableFAB>

        {/* ── Guía gestual derecha ─────────────────────────────────── */}
        <LinearGradient
          colors={["transparent", "rgba(0,0,0,0.06)"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          pointerEvents="none"
          style={{ position: "absolute", right: 0, top: "50%", bottom: 0, width: "25%" }}
        />

      </View>
    </Modal>
  );
}

// ─── Styles ────────────────────────────────────────────────────────────────────

const BORDER = "rgba(0,0,0,0.08)";
const TEXT   = "#111827";
const DIM    = "#6B7280";

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F3EF" },

  // ── Handle ──────────────────────────────────────────────────────────────────
  handleZone: { paddingTop: 10, paddingBottom: 4, alignItems: "center" },
  handlePill: { width: 40, height: 4, backgroundColor: "rgba(0,0,0,0.12)", borderRadius: 2 },

  // ── TOP: identidad compacta ──────────────────────────────────────────────────
  topIdent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 6,
  },
  goPill: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  goPillTxt: {
    color: "#ffffff",
    fontSize: 14,
    fontFamily: "Inter_900Black", fontWeight: "900",
    letterSpacing: 1,
  },
  identName: {
    color: TEXT,
    fontSize: 15,
    fontFamily: "Inter_700Bold", fontWeight: "800",
    letterSpacing: 0.1,
  },
  identPlan: {
    color: DIM,
    fontSize: 11,
    fontWeight: "500",
    marginTop: 1,
  },
  activePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#3D9A8440",
    backgroundColor: "#3D9A8410",
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#3D9A84" },
  activeTxt: { color: "#3D9A84", fontSize: 10, fontFamily: "Inter_700Bold", fontWeight: "800", letterSpacing: 0.4 },

  // ── Empresa bar ─────────────────────────────────────────────────────────────
  empresaBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingBottom: 8,
    marginTop: 2,
  },
  empresaBarTxt: { color: DIM, fontSize: 11, fontWeight: "400" },

  // ── BOTTOM DOCK ─────────────────────────────────────────────────────────────
  dock: {
    paddingHorizontal: 16,
    paddingTop: 4,
    backgroundColor: "#F5F3EF",
  },
  dockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderRadius: 16,
    marginBottom: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: BORDER,
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  dockIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dockLabel: { color: TEXT, fontSize: 14, fontWeight: "700" },
  dockSub:   { color: DIM, fontSize: 11, marginTop: 1 },

  dockDivider: { height: 1, backgroundColor: BORDER, marginBottom: 10, marginHorizontal: 4 },

  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "rgba(194,90,90,0.20)",
  },
  signOutTxt: { color: "#C25A5A", fontSize: 13, fontWeight: "700", letterSpacing: 0.3 },

  // ── Sub-screen header ───────────────────────────────────────────────────────
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: "#FFFFFF",
  },
  backBtn:  { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  subTitle: { flex: 1, textAlign: "center", color: TEXT, fontSize: 15, fontFamily: "Inter_700Bold", fontWeight: "800" },

  // ── Hub menu rows ────────────────────────────────────────────────────────────
  menuRow: {
    flexDirection: "row", alignItems: "center", gap: 14,
    paddingHorizontal: 16, paddingVertical: 13,
    borderRadius: 14, marginBottom: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1, borderColor: BORDER,
    shadowColor: "#000", shadowOpacity: 0.03,
    shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1,
  },
  menuIcon:  { width: 38, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  menuLabel: { color: TEXT, fontSize: 13, fontWeight: "700" },
  menuSub:   { color: DIM, fontSize: 11, marginTop: 1, fontWeight: "400" },

  // ── Sub-screen content ───────────────────────────────────────────────────────
  scroll:   { flex: 1, padding: 16 },
  card:     { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 18, borderWidth: 1, borderColor: BORDER, marginBottom: 12 },
  listRow:  { backgroundColor: "#FFFFFF", borderRadius: 14, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: BORDER, flexDirection: "row", alignItems: "center", gap: 12 },
  listIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  listLabel:{ color: TEXT, fontSize: 13, fontWeight: "700" },
  listSub:  { color: DIM, fontSize: 11, marginTop: 1 },

  // ── FABs ─────────────────────────────────────────────────────────────────────
  fabBtn: {
    width: 44, height: 44, borderRadius: 13,
    backgroundColor: "#0F0F0F",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOpacity: 0.40,
    shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 10,
  },
});

/**
 * GoOcrImportSheet
 * ─────────────────────────────────────────────────────────────────────────────
 * Modal unificado para importar servicios desde imagen, PDF o enlace web.
 * GO IA usa aquí el mismo revisor, pero su entrada queda bloqueada hasta que
 * exista un intérprete empresarial autorizado por el servidor.
 *
 * Fases:
 *   url_input  → (solo isUrl=true) El usuario pega/escribe la URL
 *   ai_input   → borrador local; no interpreta ni envía al abrir
 *   processing → Animación de escaneo mientras se analiza la fuente
 *   review     → Lista editable con checkboxes para confirmar la importación
 *   error      → Mensaje de error + botón reintentar
 *
 * Public HTML, images and PDF are read by the same protected server route.
 */

import React, { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Easing,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/contexts/LanguageContext";
import { extractCatalogFile, extractPublicCatalog, interpretCatalogWithGoAi, type CatalogImportCandidate, type CatalogImportService } from "@/data/catalogImport";
import type { CatalogOwnerScope } from "@/data/catalogImport";
import type { SavedService } from "@/contexts/GoBusinessConfigContext";
import { catalogServiceId } from "@/data/catalogReview";
import { GoPressable } from "@/components/ui/GoPressable";
import { catalogImportErrorMessage } from "@/data/catalogImportError";
import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";

// ── Tokens ────────────────────────────────────────────────────────────────────

const BG     = "#F5F3EF";
const CARD   = "#FFFFFF";
const BORDER = "rgba(0,0,0,0.07)";
const TEXT   = "#111827";
const GRAY   = "#6B7280";
const DIM    = "#9CA3AF";
const BLUE   = "#4A80BD";
const PURPLE = "#7C69BE";
const GREEN  = "#22C55E";
const TEAL   = "#3D9A84";
const RED    = "#EF4444";

// ── API base ──────────────────────────────────────────────────────────────────

// ── Types ──────────────────────────────────────────────────────────────────────

type Phase = "url_input" | "ai_input" | "processing" | "review" | "error";

type ExtractedSvc = {
  id:          string;
  selected:    boolean;
  name: string;
  description: string;
  priceInput: string;
  durationInput: string;
  category: string;
  variant: string;
  kind: "service" | "product";
  needsReview: boolean;
  updateId?: string;
  updateName?: string;
};

export type GoOcrImportSheetProps = {
  visible:   boolean;
  sourceFile?: { source: "image" | "pdf"; mime: string; content_base64: string } | null;
  isUrl?:    boolean;
  isAi?: boolean;
  aiAvailable?: boolean;
  onTryAi?: () => Promise<void>;
  onChooseAiImage?: () => void;
  onChooseAiPdf?: () => void;
  onRemoveAiFile?: () => void;
  defaultKind?: "service" | "product";
  businessId: string;
  ownerScope?: CatalogOwnerScope;
  existingServices?: SavedService[];
  onClose:   () => void;
  onImport:  (services: (CatalogImportService & {updateId?:string})[]) => Promise<void>;
};

// ── Hint texts ────────────────────────────────────────────────────────────────

const IMG_HINTS    = ["Analizando imagen…",   "Detectando entradas…", "Extrayendo precios…",    "Casi listo…"];
const PDF_HINTS    = ["Leyendo documento…",   "Detectando entradas…", "Extrayendo tarifas…",    "Casi listo…"];
const URL_HINTS    = ["Leyendo la página…",   "Detectando entradas…", "Extrayendo precios…",    "Casi listo…"];
const IMG_HINTS_EN = ["Analysing image…",     "Detecting items…",   "Extracting prices…",     "Almost done…"];
const PDF_HINTS_EN = ["Reading document…",    "Detecting items…",   "Extracting rates…",      "Almost done…"];
const URL_HINTS_EN = ["Reading the page…",    "Detecting items…",   "Extracting prices…",     "Almost done…"];

// ── URL example hints ─────────────────────────────────────────────────────────

const URL_EXAMPLES = [
  "tu-restaurante.com/carta",
  "mi-clinica.es/servicios",
  "peluqueria.com/tarifas",
];

// ── Component ─────────────────────────────────────────────────────────────────

export function GoOcrImportSheet({
  visible,
  sourceFile,
  isUrl = false,
  isAi = false,
  aiAvailable = false,
  onTryAi,
  onChooseAiImage,
  onChooseAiPdf,
  onRemoveAiFile,
  defaultKind = "service",
  businessId,
  ownerScope,
  existingServices = [],
  onClose,
  onImport,
}: GoOcrImportSheetProps) {
  const {styles:s,color:activityColor}=useBusinessActivityPresentation(baseStyles);
  const insets              = useSafeAreaInsets();
  const { height: SCREEN_H } = Dimensions.get("window");
  const { lang } = useLanguage();
  const isPdf = sourceFile?.source === "pdf";

  const [phase,    setPhase]    = useState<Phase>("processing");
  const [svcs,     setSvcs]     = useState<ExtractedSvc[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [hintIdx,  setHintIdx]  = useState(0);
  const [url,      setUrl]      = useState("");
  const [aiText, setAiText] = useState("");
  const [aiConsent, setAiConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const extractionGeneration = useRef(0);
  const aiRequestId=useRef<string | undefined>(undefined);
  const confirmPending=useRef(false);

  // Keep latest values for async callbacks
  const isPdfRef  = useRef(sourceFile?.source === "pdf");
  const isUrlRef  = useRef(isUrl);
  const urlRef    = useRef(url);
  isPdfRef.current  = sourceFile?.source === "pdf";
  isUrlRef.current  = isUrl;
  urlRef.current    = url;

  // Animations
  const slideAnim = useRef(new Animated.Value(SCREEN_H)).current;
  const scanAnim  = useRef(new Animated.Value(0)).current;
  const fadeAnim  = useRef(new Animated.Value(0)).current;

  // ── Visibility ────────────────────────────────────────────────────────────

  useEffect(() => {
    extractionGeneration.current++;
    if (visible) {
      aiRequestId.current=undefined;
      if (isAi) {
        setPhase("ai_input");
        setAiText("");
        setAiConsent(false);
      } else if (isUrl) {
        setPhase("url_input");
        setUrl("");
      } else {
        if (sourceFile) void doExtract(undefined, sourceFile);
        else { setPhase("error"); setErrorMsg("Selecciona una fotografía o PDF."); }
      }
      Animated.timing(slideAnim, {
        toValue: 0, duration: 340,
        useNativeDriver: true, easing: Easing.out(Easing.cubic),
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_H, duration: 240,
        useNativeDriver: true, easing: Easing.in(Easing.cubic),
      }).start();
    }
  }, [visible, businessId, isAi]);

  // ── Scan animation ────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "processing") return;

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanAnim, { toValue: 1, duration: 1100, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
        Animated.timing(scanAnim, { toValue: 0, duration: 1100, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
      ])
    );
    loop.start();

    const hints = lang === "en"
      ? (isUrlRef.current ? URL_HINTS_EN : isPdfRef.current ? PDF_HINTS_EN : IMG_HINTS_EN)
      : (isUrlRef.current ? URL_HINTS    : isPdfRef.current ? PDF_HINTS    : IMG_HINTS);
    const hintInt = setInterval(() => setHintIdx(i => (i + 1) % hints.length), 1600);

    return () => { loop.stop(); clearInterval(hintInt); };
  }, [phase]);

  // ── Fade in review ────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase === "review") {
      fadeAnim.setValue(0);
      Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true, easing: Easing.out(Easing.ease) }).start();
    }
  }, [phase]);

  // ── API call ──────────────────────────────────────────────────────────────

  const showCandidates = (candidates: CatalogImportCandidate[], file?: NonNullable<typeof sourceFile>) => {
    setSvcs(candidates.map((sv, i) => ({
      id: `ex_${Date.now()}_${i}`, name: sv.name,
      priceInput: sv.price === null ? "" : String(sv.price),
      durationInput: sv.duration === null ? "" : String(sv.duration),
      description: sv.description, category: sv.category ?? "", variant: sv.variant ?? "",
      kind: defaultKind, needsReview: sv.needsReview === true || !!file || isAi, selected: true,
    })));
    setPhase("review");
  };

  const doExtract = async (extractUrl?: string, file?: NonNullable<typeof sourceFile>) => {
    const generation = ++extractionGeneration.current;
    setPhase("processing");
    setSvcs([]);
    setErrorMsg("");
    setHintIdx(0);

    try {
      if (!extractUrl && !file) throw new Error("Selecciona una fuente de catálogo.");
      const candidates = extractUrl ? await extractPublicCatalog(businessId, extractUrl,ownerScope)
        : await extractCatalogFile(businessId, file!.source, file!.mime, file!.content_base64,ownerScope);
      if (generation !== extractionGeneration.current) return;
      showCandidates(candidates, file);
    } catch (err: any) {
      if (generation !== extractionGeneration.current) return;
      setErrorMsg(catalogImportErrorMessage(err));
      setPhase("error");
    }
  };

  const handleAiInterpret = async () => {
    if (!aiAvailable || !aiConsent || (!aiText.trim() && !sourceFile)) return;
    const generation = ++extractionGeneration.current;
    setPhase("processing"); setErrorMsg("");
    try {
      aiRequestId.current??="xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);});
      const candidates = await interpretCatalogWithGoAi(businessId, aiText, sourceFile ?? null, aiConsent,ownerScope,aiRequestId.current);
      if (generation === extractionGeneration.current) showCandidates(candidates, sourceFile ?? undefined);
    } catch (error) {
      if (generation !== extractionGeneration.current) return;
      setErrorMsg(catalogImportErrorMessage(error));
      setPhase("error");
    }
  };

  useEffect(()=>{aiRequestId.current=undefined;},[sourceFile]);

  // ── URL handlers ──────────────────────────────────────────────────────────

  const handleAnalyzeUrl = () => {
    const trimmed = urlRef.current.trim();
    if (!trimmed) return;

    const withProtocol = trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;

    try { new URL(withProtocol); } catch {
      Alert.alert(
        lang === "en" ? "Invalid URL" : "URL inválida",
        lang === "en"
          ? "Please enter a valid link.\nExample: https://my-business.com/services"
          : "Por favor, introduce un enlace válido.\nEjemplo: https://mi-negocio.com/servicios"
      );
      return;
    }

    Keyboard.dismiss();
    Haptics.selectionAsync().catch(() => {});
    doExtract(withProtocol);
  };

  // ── Service actions ───────────────────────────────────────────────────────

  const toggleSvc = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSvcs(prev => prev.map(s => s.id === id ? { ...s, selected: !s.selected } : s));
  };
  const patchSvc = (id: string, patch: Partial<ExtractedSvc>) =>
    setSvcs(prev => prev.map(s => s.id === id ? { ...s, ...patch } : s));
  const removeSvc = (id: string) => {
    Haptics.selectionAsync().catch(() => {});
    setSvcs(prev => prev.filter(s => s.id !== id));
  };

  const allSelected    = svcs.length > 0 && svcs.every(s => s.selected);
  const selectedCount  = svcs.filter(s => s.selected).length;

  const toggleAll = () => {
    Haptics.selectionAsync().catch(() => {});
    setSvcs(prev => prev.map(s => ({ ...s, selected: !allSelected })));
  };

  const handleConfirm = async () => {
    if (confirmPending.current) return;
    const selected = svcs.filter(s => s.selected);
    if (!selected.length || selected.some(s => s.name.trim().length < 2
      || !/^\d{1,6}(?:[,.]\d{1,2})?$/.test(s.priceInput.trim())
      || Number(s.priceInput.replace(",", ".")) > 100000
      || (s.kind === "service" && (!/^\d{1,4}$/.test(s.durationInput.trim())
      || Number(s.durationInput) < 1 || Number(s.durationInput) > 1440)))) {
      Alert.alert(lang === "en" ? "Review services" : "Revisa los servicios",
        lang === "en" ? "Review the name and price. Services also need a duration."
          : "Revisa nombre y precio. Los servicios también necesitan duración.");
      return;
    }
    setSaving(true);
    confirmPending.current=true;
    try {
      await onImport(selected.map(s => ({ name: s.name.trim(), description: s.description,
        duration: s.kind === "product" ? 0 : Number(s.durationInput), price: Number(s.priceInput.replace(",", ".")), capacity: 1,
        kind: s.kind, category: s.category.trim(), variant: s.variant.trim(), ...(s.updateId?{updateId:s.updateId}:{}), ...(s.updateName?{updateName:s.updateName}:{}) })));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (error) {
      Alert.alert(lang === "en" ? "Import not saved" : "Importación no guardada",
        error instanceof Error ? error.message : "No se pudo confirmar la importación.");
    } finally { setSaving(false);confirmPending.current=false; }
  };

  // ── Header metadata ───────────────────────────────────────────────────────

  const sourceIcon: any  = isAi ? "message-circle" : isUrl ? "globe" : isPdf ? "file-text" : "camera";
  const sourceColor = activityColor(BLUE);
  const sourceLabelShort = isAi ? "GO IA" : isUrl
    ? (lang === "en" ? "Web link"   : "Enlace web")
    : isPdf
      ? (lang === "en" ? "From PDF"    : "Desde PDF")
      : (lang === "en" ? "From image"  : "Desde imagen");
  const headerTitle =
    phase === "ai_input" ? (lang === "en" ? "Import with GO AI" : "Importar con GO IA") :
    phase === "url_input"  ? (lang === "en" ? "Import from link"   : "Importar desde enlace") :
    phase === "processing" ? (lang === "en" ? "Importing rate card" : "Importando tarifa")     :
    phase === "review"     ? (lang === "en" ? "Review and confirm"  : "Revisar y confirmar")   :
                             (lang === "en" ? "Import error"        : "Error de importación");

  // ── Render: URL input ─────────────────────────────────────────────────────

  const renderUrlInput = () => (
    <ScrollView
      style={s.urlScroll}
      contentContainerStyle={s.urlScrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Illustration */}
      <View style={s.urlIllus}>
        <View style={s.urlGlobeRing}>
          <Feather name="globe" size={38} color={TEAL} />
        </View>
      </View>

      <Text style={s.urlTitle}>{lang === "en" ? "Paste your rate card link" : "Pega el enlace de tu tarifa"}</Text>
      <Text style={s.urlSubtitle}>
        {lang === "en"
          ? "Online menu, digital catalogue, services page, price list or booking page."
          : "Carta online, menú digital, web de servicios, catálogo de precios o página de reservas."}
      </Text>

      {/* URL input field */}
      <View style={s.urlFieldRow}>
        <Feather name="link-2" size={16} color={DIM} />
        <TextInput
          style={s.urlField}
          value={url}
          onChangeText={v => { setUrl(v); urlRef.current = v; }}
          placeholder="https://mi-negocio.com/servicios"
          placeholderTextColor={DIM}
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={handleAnalyzeUrl}
          autoFocus={false}
        />
        {url.length > 0 && (
          <GoPressable
            onPress={() => { setUrl(""); urlRef.current = ""; }}
            hitSlop={10}
          >
            <Feather name="x" size={15} color={DIM} />
          </GoPressable>
        )}
      </View>

      {/* Example chips */}
      <Text style={s.urlExamplesLabel}>{lang === "en" ? "Examples" : "Ejemplos"}</Text>
      <View style={s.urlExamplesRow}>
        {URL_EXAMPLES.map(ex => (
          <GoPressable
            key={ex}
            onPress={() => { const v = `https://${ex}`; setUrl(v); urlRef.current = v; }}
            style={s.urlExampleChip}
          >
            <Feather name="corner-right-down" size={10} color={TEAL} />
            <Text style={s.urlExampleTxt}>{ex}</Text>
          </GoPressable>
        ))}
      </View>

      {/* Analyze button */}
      <GoPressable
        onPress={handleAnalyzeUrl}
        disabled={!url.trim()}
        style={[s.analyzeBtn, !url.trim() && s.analyzeBtnDisabled]}
      >
        <Feather name="search" size={15} color="#fff" />
        <Text style={s.analyzeBtnTxt}>{lang === "en" ? "Analyse link" : "Analizar enlace"}</Text>
      </GoPressable>

      {/* Disclaimer */}
      <View style={s.urlDisclaimer}>
        <Feather name="shield" size={12} color={DIM} />
        <Text style={s.urlDisclaimerTxt}>
          {lang === "en"
            ? "GO will read the page and try to detect services automatically. You can always review and correct before saving."
            : "GO leerá la página e intentará detectar el catálogo automáticamente. Siempre podrás revisar y corregir antes de guardar."}
        </Text>
      </View>
    </ScrollView>
  );

  const renderAiInput = () => (
    <ScrollView style={s.urlScroll} contentContainerStyle={s.urlScrollContent}
      keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={s.urlTitle}>{lang === "en" ? "Describe your catalogue" : "Describe tu catálogo"}</Text>
      <Text style={s.urlSubtitle}>{lang === "en"
        ? "Write or dictate with the keyboard microphone. You can also attach a photo or PDF. Nothing is sent when you open this screen."
        : "Escribe o dicta con el micrófono del teclado. También puedes adjuntar una foto o PDF. Al abrir esta pantalla no se envía nada."}</Text>
      <TextInput testID="catalog-ai-text" style={[s.svcNameInput, { minHeight: 116, textAlignVertical: "top", marginBottom: 12 }]}
        multiline maxLength={4000} value={aiText} onChangeText={value=>{aiRequestId.current=undefined;setAiText(value);}}
        placeholder={lang === "en" ? "e.g. Haircut 25 €, 30 min; colour 45 €, 90 min" : "Ej.: Corte 25 €, 30 min; tinte 45 €, 90 min"}
        placeholderTextColor={DIM} accessibilityLabel={lang === "en" ? "Catalogue text" : "Texto del catálogo"} />
      <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
        <GoPressable testID="catalog-ai-photo" accessibilityRole="button" onPress={onChooseAiImage}
          style={[s.retryBtn, { flex: 1 }]}><Feather name="camera" size={15} color={BLUE} />
          <Text style={s.retryBtnTxt}>{lang === "en" ? "Photo" : "Fotografía"}</Text></GoPressable>
        <GoPressable testID="catalog-ai-pdf" accessibilityRole="button" onPress={onChooseAiPdf}
          style={[s.retryBtn, { flex: 1 }]}><Feather name="file-text" size={15} color={PURPLE} />
          <Text style={s.retryBtnTxt}>PDF</Text></GoPressable>
      </View>
      {!!sourceFile && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <Text style={{ color: TEXT, flex: 1 }}>{sourceFile.source === "pdf" ? "PDF" : (lang === "en" ? "Photo" : "Fotografía")} {lang === "en" ? "attached locally" : "adjunto localmente"}</Text>
        <GoPressable accessibilityRole="button" accessibilityLabel={lang === "en" ? "Remove attachment" : "Quitar adjunto"}
          onPress={() => onRemoveAiFile?.()}><Feather name="x" size={18} color={GRAY} /></GoPressable>
      </View>}
      <GoPressable testID="catalog-ai-consent" accessibilityRole="checkbox" accessibilityState={{ checked: aiConsent }}
        onPress={() => setAiConsent(value => !value)} style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 14 }}>
        <Feather name={aiConsent ? "check-square" : "square"} size={19} color={aiConsent ? TEAL : GRAY} />
        <Text style={{ color: TEXT, flex: 1, fontSize: 13, lineHeight: 19 }}>{lang === "en"
          ? "I authorise sending this text and the selected photo (or locally recognized PDF rows) to OpenAI through GO AI. I have checked that the selected page contains only the catalogue. This uses the existing GO AI budget. I will review prices, currency and allergens before saving."
          : "Autorizo enviar este texto y la fotografía seleccionada (o las filas del PDF leídas en GO) a OpenAI mediante GO IA. He comprobado que la página contiene solo el catálogo. Se utiliza el presupuesto existente de GO IA. Revisaré precios, moneda y alérgenos antes de guardar."}</Text>
      </GoPressable>
      {!aiAvailable && <Text accessibilityRole="alert" style={{ color: GRAY, fontSize: 13, marginBottom: 14 }}>
        {lang === "en" ? "GO AI catalogue interpretation is not active. Nothing has been sent or saved. Use photo, PDF or web import instead."
          : "La interpretación de catálogos con GO IA no está activa. No se ha enviado ni guardado nada. Puedes usar fotografía, PDF o web."}
      </Text>}
      <GoPressable testID="catalog-ai-interpret" accessibilityRole="button" onPress={handleAiInterpret}
        disabled={!aiAvailable || !aiConsent || (!aiText.trim() && !sourceFile)}
        style={[s.analyzeBtn, (!aiAvailable || !aiConsent || (!aiText.trim() && !sourceFile)) && s.analyzeBtnDisabled]}>
        <Feather name="message-circle" size={15} color="#fff" />
        <Text style={s.analyzeBtnTxt}>{lang === "en" ? "Interpret with GO AI" : "Interpretar con GO IA"}</Text>
      </GoPressable>
    </ScrollView>
  );

  // ── Render: Processing ────────────────────────────────────────────────────

  const DOC_H  = 130;
  const beamTY = scanAnim.interpolate({ inputRange: [0, 1], outputRange: [0, DOC_H - 3] });
  const hints = lang === "en"
    ? (isUrl ? URL_HINTS_EN : isPdf ? PDF_HINTS_EN : IMG_HINTS_EN)
    : (isUrl ? URL_HINTS    : isPdf ? PDF_HINTS    : IMG_HINTS);
  const processingTitle = lang === "en"
    ? (isUrl ? "Analysing link"   : isPdf ? "Reading PDF"   : "Analysing image")
    : (isUrl ? "Analizando enlace" : isPdf ? "Leyendo PDF"  : "Analizando imagen");

  const renderProcessing = () => (
    <View style={s.processingWrap}>
      <View style={s.docOuter}>
        <View style={[s.docIllus, { height: DOC_H }]}>
          {[0, 1, 2, 3, 4].map(i => (
            <View key={i} style={[s.docLine, { width: `${65 + (i % 2) * 20}%` as any, opacity: 0.22 }]} />
          ))}
          <Animated.View style={[s.scanBeam, { transform: [{ translateY: beamTY }] }]} />
        </View>
        <View style={s.docFold} />
      </View>

      <Text style={s.processingTitle}>{processingTitle}</Text>
      <Text style={s.processingHint}>{hints[hintIdx % hints.length]}</Text>
      <Text style={s.processingNote}>
        {lang === "en"
          ? "GO will automatically detect names, prices and durations."
          : "GO detectará nombres y precios; revisa los datos antes de guardar."}
      </Text>
    </View>
  );

  // ── Render: Review ────────────────────────────────────────────────────────

  const renderReview = () => (
    <Animated.View style={[s.reviewWrap, { opacity: fadeAnim }]}>
      <View style={s.reviewSubHeader}>
        <View style={s.detectedBadge}>
          <Feather name="check-circle" size={13} color={GREEN} />
          <Text style={s.detectedBadgeTxt}>
            {lang === "en"
              ? `${svcs.length} item${svcs.length !== 1 ? "s" : ""} detected`
              : `${svcs.length} entrada${svcs.length !== 1 ? "s" : ""} detectada${svcs.length !== 1 ? "s" : ""}`}
          </Text>
        </View>
        <GoPressable onPress={toggleAll} hitSlop={8}>
          <Text style={s.toggleAllTxt}>{allSelected ? (lang === "en" ? "Deselect all" : "Deseleccionar todo") : (lang === "en" ? "Select all" : "Seleccionar todo")}</Text>
        </GoPressable>
      </View>

      <Text style={s.reviewHint} testID="catalog-review-warning">
        {lang === "en" ? "Check every name, price and currency. Unclear allergens require manual review; nothing has been saved."
          : "Comprueba cada nombre, precio y moneda. Los alérgenos dudosos requieren revisión manual; todavía no se ha guardado nada."}
      </Text>
      {!!sourceFile && sourceFile.source==="image" && !isAi && onTryAi && <GoPressable
        testID="catalog-review-try-ai" onPress={onTryAi}>
        <Text style={s.toggleAllTxt}>{lang === "en" ? "Review this photograph with GO AI" : "Revisar esta fotografía con GO IA"}</Text>
      </GoPressable>}
      <ScrollView
        style={s.reviewScroll}
        contentContainerStyle={s.reviewScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {svcs.map(svc => (
          <View key={svc.id} style={[s.svcCard, !svc.selected && s.svcCardDimmed]}>
            <GoPressable onPress={() => toggleSvc(svc.id)} hitSlop={8} style={s.checkboxWrap}>
              <View style={[s.checkbox, svc.selected && s.checkboxActive]}>
                {svc.selected && <Feather name="check" size={11} color="#fff" />}
              </View>
            </GoPressable>

            <View style={s.svcFields}>
              {existingServices.some(value=>(value.duration===0)===(svc.kind==="product")&&value.name.trim().toLocaleLowerCase()===svc.name.trim().toLocaleLowerCase()) && <GoPressable testID={'catalog-duplicate-'+svc.id} onPress={()=>{const match=existingServices.find(value=>(value.duration===0)===(svc.kind==="product")&&value.name.trim().toLocaleLowerCase()===svc.name.trim().toLocaleLowerCase());patchSvc(svc.id,{updateId:ownerScope&&!svc.updateId&&match?catalogServiceId(businessId,match):undefined,updateName:!ownerScope&&!svc.updateName?match?.name:undefined});}}><Text style={s.reviewHint}>{svc.updateId||svc.updateName?'Actualizar existente · conservar identidad y reservas':'Ya existe · se omitirá. Pulsar para actualizar.'}</Text></GoPressable>}
              {svc.needsReview && <Text style={s.reviewHint}>
                {lang === "en" ? "Check OCR values before saving" : "Revisa los datos reconocidos antes de guardar"}
              </Text>}
              <GoPressable accessibilityRole="button" onPress={() => patchSvc(svc.id, { kind: svc.kind === "product" ? "service" : "product" })}>
                <Text style={s.toggleAllTxt}>{svc.kind === "product" ? "Producto · cambiar a servicio" : "Servicio · cambiar a producto"}</Text>
              </GoPressable>
              <TextInput
                style={[s.svcNameInput, !svc.selected && { color: DIM }]}
                value={svc.name}
                onChangeText={v => patchSvc(svc.id, { name: v })}
                placeholder={lang === "en" ? "Item name" : "Nombre de la entrada"}
                placeholderTextColor={DIM}
                returnKeyType="done"
                editable={svc.selected}
              />
              <TextInput
                style={[s.svcNameInput, !svc.selected && { color: DIM }]}
                value={svc.description}
                onChangeText={v => patchSvc(svc.id, { description: v })}
                placeholder={lang === "en" ? "Description (optional)" : "Descripción (opcional)"}
                placeholderTextColor={DIM}
                editable={svc.selected}
                maxLength={1000}
              />
              <TextInput style={s.svcNameInput} value={svc.category} onChangeText={v => patchSvc(svc.id, { category: v })}
                placeholder={lang === "en" ? "Category (optional)" : "Categoría (opcional)"} placeholderTextColor={DIM} editable={svc.selected} maxLength={80} />
              <TextInput style={s.svcNameInput} value={svc.variant} onChangeText={v => patchSvc(svc.id, { variant: v })}
                placeholder={lang === "en" ? "Variant (optional)" : "Variante (opcional)"} placeholderTextColor={DIM} editable={svc.selected} maxLength={80} />
              <View style={s.svcMetaRow}>
                <View style={s.metaChip}>
                  <TextInput
                    style={s.metaInput}
                    value={svc.priceInput}
                    onChangeText={v => patchSvc(svc.id, { priceInput: v })}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={DIM}
                    editable={svc.selected}
                    returnKeyType="done"
                    selectTextOnFocus
                  />
                  <Text style={s.metaUnit}>€</Text>
                </View>
                {svc.kind === "service" && <View style={s.metaChip}>
                  <TextInput
                    style={s.metaInput}
                    value={svc.durationInput}
                    onChangeText={v => patchSvc(svc.id, { durationInput: v })}
                    keyboardType="numeric"
                    editable={svc.selected}
                    returnKeyType="done"
                    selectTextOnFocus
                  />
                  <Text style={s.metaUnit}>min</Text>
                </View>}
              </View>
            </View>

            <GoPressable onPress={() => removeSvc(svc.id)} hitSlop={10} style={s.svcDeleteBtn}>
              <Feather name="x" size={15} color={DIM} />
            </GoPressable>
          </View>
        ))}

        {svcs.length === 0 && (
          <View style={s.emptyState}>
            <Feather name="inbox" size={32} color={DIM} />
            <Text style={s.emptyStateTxt}>{lang === "en" ? "All services removed" : "Todos los servicios eliminados"}</Text>
          </View>
        )}
        <View style={{ height: 120 }} />
      </ScrollView>

      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <GoPressable onPress={onClose} style={s.cancelBtn}>
          <Text style={s.cancelBtnTxt}>{lang === "en" ? "Cancel" : "Cancelar"}</Text>
        </GoPressable>
        <GoPressable
          onPress={handleConfirm}
          disabled={selectedCount === 0 || saving}
          style={[s.confirmBtn, (selectedCount === 0 || saving) && s.confirmBtnDisabled]}
        >
          <Feather name="download" size={14} color="#fff" />
          <Text style={s.confirmBtnTxt}>
            {lang === "en"
              ? `Add ${selectedCount} item${selectedCount !== 1 ? "s" : ""}`
              : `Añadir ${selectedCount} entrada${selectedCount !== 1 ? "s" : ""}`}
          </Text>
        </GoPressable>
      </View>
    </Animated.View>
  );

  // ── Render: Error ─────────────────────────────────────────────────────────

  const renderError = () => (
    <View style={s.errorWrap}>
      <View style={s.errorIconWrap}>
        <Feather name="alert-circle" size={38} color={RED} />
      </View>
      <Text style={s.errorTitle}>{lang === "en" ? "Could not read the source" : "No se pudo leer la fuente"}</Text>
      <Text style={s.errorMsg}>{errorMsg}</Text>
      {!!sourceFile && sourceFile.source==="image" && !isAi && onTryAi && <GoPressable
        testID="catalog-ocr-try-ai" onPress={onTryAi} style={s.retryBtn}>
        <Feather name="zap" size={14} color={BLUE}/>
        <Text style={s.retryBtnTxt}>{lang==="en"?"Interpret with GO AI":"Interpretar con GO IA"}</Text>
      </GoPressable>}
      {isUrl && (
        <GoPressable
          onPress={() => setPhase("url_input")}
          style={[s.retryBtn, { marginBottom: 8 }]}
        >
          <Feather name="edit-2" size={14} color={TEAL} />
          <Text style={[s.retryBtnTxt, { color: TEAL }]}>{lang === "en" ? "Change link" : "Cambiar enlace"}</Text>
        </GoPressable>
      )}
      {isUrl && <GoPressable
        onPress={() => doExtract(urlRef.current)}
        style={s.retryBtn}
      >
        <Feather name="refresh-cw" size={14} color={BLUE} />
        <Text style={s.retryBtnTxt}>{lang === "en" ? "Try again" : "Intentar de nuevo"}</Text>
      </GoPressable>}
      {isAi && <GoPressable onPress={() => setPhase("ai_input")} style={s.retryBtn}>
        <Feather name="edit-2" size={14} color={BLUE} />
        <Text style={s.retryBtnTxt}>{lang === "en" ? "Review request" : "Revisar solicitud"}</Text>
      </GoPressable>}
      {!!sourceFile && !isAi && <GoPressable onPress={() => doExtract(undefined, sourceFile)} style={s.retryBtn}>
        <Feather name="refresh-cw" size={14} color={BLUE} />
        <Text style={s.retryBtnTxt}>{lang === "en" ? "Try again" : "Intentar de nuevo"}</Text>
      </GoPressable>}
      {!!sourceFile && !isAi && /No se encontraron/.test(errorMsg) &&
        <Text style={s.errorMsg}>{lang === "en" ? "You can review the document or enter the missing data manually." : "Puedes revisar el documento o introducir los datos que faltan manualmente."}</Text>}
    </View>
  );

  // ── Main render ───────────────────────────────────────────────────────────

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={()=>{if(!saving)onClose();}}
      statusBarTranslucent
    >
      <View style={s.overlay}>
        <Animated.View
          style={[
            s.sheet,
            { paddingTop: Math.max(insets.top + 12, 28), transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Header */}
          <View style={s.header}>
            <View style={s.headerLeft}>
              <View style={[s.sourceIcon, { backgroundColor: sourceColor + "18" }]}>
                <Feather name={sourceIcon} size={15} color={sourceColor} />
              </View>
              <View>
                <Text style={s.headerTitle}>{headerTitle}</Text>
                <Text style={s.headerSub}>{sourceLabelShort}</Text>
              </View>
            </View>
            <GoPressable disabled={saving} onPress={onClose} hitSlop={10} style={s.closeBtn}>
              <Feather name="x" size={22} color={GRAY} />
            </GoPressable>
          </View>

          <View style={s.divider} />

          {/* Body */}
          <View style={s.body}>
            {phase === "url_input"  && renderUrlInput()}
            {phase === "ai_input" && renderAiInput()}
            {phase === "processing" && renderProcessing()}
            {phase === "review"     && renderReview()}
            {phase === "error"      && renderError()}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: BG,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "95%",
    minHeight: "60%",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
    overflow: "hidden",
  },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  headerLeft:  { flexDirection: "row", alignItems: "center", gap: 10 },
  sourceIcon:  { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 16, fontWeight: "800", color: TEXT },
  headerSub:   { fontSize: 11, color: DIM, marginTop: 1 },
  closeBtn: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.06)",
    alignItems: "center", justifyContent: "center",
  },
  divider: { height: 1, backgroundColor: BORDER },
  body:    { flex: 1 },

  // ── URL Input ─────────────────────────────────────────────────────────────
  urlScroll:        { flex: 1 },
  urlScrollContent: { padding: 20, paddingBottom: 32 },
  urlIllus: {
    alignItems: "center",
    marginBottom: 16,
    marginTop: 8,
  },
  urlGlobeRing: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: TEAL + "12",
    borderWidth: 1.5,
    borderColor: TEAL + "25",
    alignItems: "center",
    justifyContent: "center",
  },
  urlTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: TEXT,
    textAlign: "center",
    marginBottom: 8,
  },
  urlSubtitle: {
    fontSize: 13,
    color: GRAY,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 20,
  },
  urlFieldRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 14 : 10,
    gap: 10,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  urlField: {
    flex: 1,
    fontSize: 14,
    color: TEXT,
    fontWeight: "500",
    paddingVertical: 0,
  },
  urlExamplesLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: DIM,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  urlExamplesRow: {
    flexDirection: "column",
    gap: 6,
    marginBottom: 20,
  },
  urlExampleChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: TEAL + "0C",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: TEAL + "20",
  },
  urlExampleTxt: {
    fontSize: 12,
    color: TEAL,
    fontWeight: "600",
  },
  analyzeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: TEAL,
    paddingVertical: 14,
    borderRadius: 14,
    marginBottom: 14,
  },
  analyzeBtnDisabled: {
    backgroundColor: DIM,
  },
  analyzeBtnTxt: {
    fontSize: 15,
    fontWeight: "800",
    color: "#fff",
  },
  urlDisclaimer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
  },
  urlDisclaimerTxt: {
    fontSize: 11,
    color: DIM,
    flex: 1,
    lineHeight: 16,
  },

  // ── Processing ────────────────────────────────────────────────────────────
  processingWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 24,
    gap: 16,
  },
  docOuter: { position: "relative", marginBottom: 8 },
  docIllus: {
    width: 110,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 16,
    gap: 8,
    alignItems: "flex-start",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  docLine:          { height: 6, backgroundColor: DIM, borderRadius: 3 },
  scanBeam:         { position: "absolute", left: 0, right: 0, height: 3, backgroundColor: BLUE, opacity: 0.75 },
  docFold: {
    position: "absolute", top: 0, right: 0, width: 20, height: 20,
    backgroundColor: BG, borderBottomLeftRadius: 6,
    borderColor: BORDER, borderBottomWidth: 1, borderLeftWidth: 1,
  },
  processingTitle:  { fontSize: 18, fontWeight: "800", color: TEXT, textAlign: "center" },
  processingHint:   { fontSize: 14, color: BLUE, fontWeight: "600", textAlign: "center" },
  processingNote:   { fontSize: 13, color: DIM, textAlign: "center", lineHeight: 19, maxWidth: 260 },

  // ── Review ────────────────────────────────────────────────────────────────
  reviewWrap: { flex: 1 },
  reviewSubHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  detectedBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: GREEN + "12",
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20,
  },
  detectedBadgeTxt: { fontSize: 12, fontWeight: "700", color: GREEN },
  toggleAllTxt:     { fontSize: 12, fontWeight: "600", color: BLUE },
  reviewScroll:        { flex: 1 },
  reviewScrollContent: { padding: 12, gap: 8 },
  svcCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    gap: 10,
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  svcCardDimmed: { opacity: 0.45 },
  checkboxWrap:  { padding: 2 },
  checkbox: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 1.5, borderColor: BORDER,
    backgroundColor: "#F3F4F6",
    alignItems: "center", justifyContent: "center",
  },
  checkboxActive:  { backgroundColor: BLUE, borderColor: BLUE },
  svcFields:       { flex: 1, gap: 6 },
  svcNameInput:    { fontSize: 14, fontWeight: "600", color: TEXT, paddingVertical: 0 },
  svcMetaRow:      { flexDirection: "row", gap: 6 },
  metaChip: {
    flexDirection: "row", alignItems: "center", gap: 3,
    backgroundColor: "#F3F4F6", borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  metaInput:  { fontSize: 12, fontWeight: "600", color: TEXT, minWidth: 28, textAlign: "center", paddingVertical: 0 },
  metaUnit:   { fontSize: 11, fontWeight: "600", color: DIM },
  svcDeleteBtn: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  emptyState:    { alignItems: "center", paddingVertical: 48, gap: 10 },
  emptyStateTxt: { fontSize: 13, color: DIM },

  // ── Footer ────────────────────────────────────────────────────────────────
  footer: {
    flexDirection: "row", alignItems: "center", gap: 10,
    padding: 16, backgroundColor: CARD,
    borderTopWidth: 1, borderTopColor: BORDER,
  },
  cancelBtn:     { paddingVertical: 13, paddingHorizontal: 18, borderRadius: 14, borderWidth: 1, borderColor: BORDER },
  cancelBtnTxt:  { fontSize: 14, fontWeight: "600", color: GRAY },
  confirmBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, backgroundColor: BLUE, paddingVertical: 13, borderRadius: 14,
  },
  confirmBtnDisabled: { backgroundColor: DIM },
  confirmBtnTxt:      { fontSize: 14, fontWeight: "800", color: "#fff" },

  // ── Error ─────────────────────────────────────────────────────────────────
  errorWrap: {
    flex: 1, alignItems: "center", justifyContent: "center",
    paddingHorizontal: 32, paddingVertical: 24, gap: 14,
  },
  errorIconWrap: {
    width: 72, height: 72, borderRadius: 20,
    backgroundColor: RED + "12",
    alignItems: "center", justifyContent: "center", marginBottom: 4,
  },
  errorTitle: { fontSize: 17, fontWeight: "800", color: TEXT, textAlign: "center" },
  errorMsg:   { fontSize: 13, color: GRAY, textAlign: "center", lineHeight: 19, maxWidth: 270 },
  reviewHint: { fontSize: 12, color: "#A36A18", fontWeight: "600" },
  retryBtn: {
    flexDirection: "row", alignItems: "center", gap: 7,
    paddingVertical: 11, paddingHorizontal: 20,
    borderRadius: 12, borderWidth: 1.5,
    borderColor: BLUE + "40", backgroundColor: BLUE + "08",
    marginTop: 4,
  },
  retryBtnTxt: { fontSize: 14, fontWeight: "700", color: BLUE },
});

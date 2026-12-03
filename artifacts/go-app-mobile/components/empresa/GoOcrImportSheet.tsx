/**
 * GoOcrImportSheet
 * ─────────────────────────────────────────────────────────────────────────────
 * Modal unificado para importar servicios desde imagen, PDF o enlace web.
 * El asistente común usa solo GO IA: autorización antes de seleccionar, interpretación
 * automática del archivo aceptado y confirmación de productos en el mismo revisor.
 * Los lectores compartidos de otras actividades se conservan.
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
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/contexts/LanguageContext";
import { extractCatalogFile, extractPublicCatalog, interpretCatalogWithGoAi, type CatalogImportCandidate, type CatalogImportService } from "@/data/catalogImport";
import type { CatalogOwnerScope } from "@/data/catalogImport";
import type { SavedService } from "@/contexts/GoBusinessConfigContext";
import { catalogServiceId } from "@/data/catalogReview";
import { CatalogCameraCapture } from "./CatalogCameraCapture";
import type { CatalogPhotoAsset } from "@/hooks/useCatalogSources";
import { GoPressable } from "@/components/ui/GoPressable";
import { catalogImportErrorMessage } from "@/data/catalogImportError";
import { useBusinessActivityPresentation } from "@/theme/businessActivityTheme";
import { assignCatalogMenuImportOrder, assignCatalogMenuOrder } from "@/data/catalogMenu";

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
  groupCategory: string;
  variant: string;
  kind: "service" | "product";
  needsReview: boolean;
  expanded?: boolean;
  nameHeight?: number;
  updateId?: string;
  updateName?: string;
  menuSectionOrder?: number;
  menuItemOrder?: number;
  menuSourceOrder?: number;
  categoryConfirmed?: boolean;
};

export type GoOcrImportSheetProps = {
  visible:   boolean;
  sourceFile?: { source: "image" | "pdf"; mime: string; content_base64: string } | null;
  isUrl?:    boolean;
  isAi?: boolean;
  automaticMenu?: boolean;
  selectionId?: string;
  aiAvailable?: boolean;
  onTryAi?: () => Promise<void>;
  cameraMode?: boolean;
  sourceBusy?: boolean;
  inputBusy?: boolean;
  sourceError?: string;
  onCameraCaptured?: (asset: CatalogPhotoAsset) => Promise<void>;
  onCameraClose?: () => void;
  onChooseAiCamera?: () => Promise<void>;
  onChooseAiImage?: () => Promise<void>;
  onChooseAiPdf?: () => Promise<void>;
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
  automaticMenu = false, selectionId,
  aiAvailable = false,
  onTryAi,
  cameraMode = false, sourceBusy = false, inputBusy = false, sourceError = "", onCameraCaptured, onCameraClose, onChooseAiCamera,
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
  const { width, fontScale } = useWindowDimensions();
  const narrowRow = width < 360 || fontScale > 1.35;
  const isPdf = sourceFile?.source === "pdf";

  const [phase,    setPhase]    = useState<Phase>("processing");
  const [svcs,     setSvcs]     = useState<ExtractedSvc[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [hintIdx,  setHintIdx]  = useState(0);
  const [url,      setUrl]      = useState("");
  const [aiText, setAiText] = useState("");
  const [aiSource, setAiSource] = useState<"file"|"url"|"text">("file");
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [showWarning, setShowWarning] = useState(false);
  const [ocrInsufficient, setOcrInsufficient] = useState(false);
  const extractionGeneration = useRef(0);
  const aiRequestId=useRef<string | undefined>(undefined);
  const confirmPending=useRef(false);
  const interpretPending=useRef(false);
  const automaticInFlight=useRef(new Set<string>());
  const automaticRuns=useRef(new Map<string,Promise<CatalogImportCandidate[]>>());
  const selectionScopes=useRef(new Map<string,string>());
  const currentKind=useRef(defaultKind); currentKind.current=defaultKind;
  useEffect(()=>{
    if(defaultKind==="product") setSvcs(rows=>rows.map(row=>row.kind==="product"?row:{...row,kind:"product"}));
  },[defaultKind]);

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
        setUrl("");setAiSource("file");
        setPrivacyOpen(false);
      } else if (isUrl) {
        setPhase("url_input");
        setUrl("");
      } else {
        setPhase("processing");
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

  // A camera session lives in this same modal. Do not start OCR until its preview is unmounted.
  useEffect(() => {
    extractionGeneration.current++;
    if (!visible || isAi || isUrl || cameraMode || sourceBusy) return;
    if (sourceFile) void doExtract(undefined, sourceFile);
    else if (sourceError) { setPhase("error"); setErrorMsg(sourceError); }
  }, [visible, businessId, isAi, isUrl, sourceFile, cameraMode, sourceBusy, sourceError]);

  // ── Scan animation ────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== "processing" || automaticMenu) return;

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
  }, [phase,automaticMenu]);

  // ── Fade in review ────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase === "review") {
      fadeAnim.setValue(0);
      Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true, easing: Easing.out(Easing.ease) }).start();
    }
  }, [phase]);

  // ── API call ──────────────────────────────────────────────────────────────

  const showCandidates = (candidates: CatalogImportCandidate[], file?: NonNullable<typeof sourceFile>) => {
    setReviewError("");
    setOcrInsufficient(!isAi && !!file && (candidates.length < 2 || candidates.some(v=>v.needsReview || !v.name.trim() || v.price === null)));
    setSvcs(assignCatalogMenuOrder(candidates.map((sv, i) => ({
      id: `ex_${Date.now()}_${i}`, name: sv.name,
      priceInput: sv.price === null ? "" : String(sv.price),
      durationInput: sv.duration === null ? "" : String(sv.duration),
      description: sv.description, category: sv.category ?? "", groupCategory: sv.category ?? "", variant: sv.variant ?? "",
      kind: currentKind.current === "product" ? "product" : sv.kind ?? currentKind.current,
      needsReview: sv.needsReview === true || !!file || isAi, selected: true, categoryConfirmed: false,
    }))));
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
    const aiUrl=aiSource==="url"?url.trim():undefined;
    if (interpretPending.current || !aiAvailable || inputBusy || (!aiText.trim() && !sourceFile && !aiUrl)) return;
    interpretPending.current=true;
    const generation = ++extractionGeneration.current;
    setPhase("processing"); setErrorMsg("");
    try {
      aiRequestId.current??="xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const n=Math.floor(Math.random()*16);return(c==="x"?n:n&3|8).toString(16);});
      const candidates = await interpretCatalogWithGoAi(businessId, aiText, aiUrl?null:sourceFile ?? null, true,ownerScope,aiRequestId.current,aiUrl);
      if (generation === extractionGeneration.current) showCandidates(candidates, sourceFile ?? undefined);
    } catch (error) {
      if (generation !== extractionGeneration.current) return;
      setErrorMsg(catalogImportErrorMessage(error, true));
      setPhase("error");
    } finally { interpretPending.current=false; }
  };

  const runMenuInterpretation = (retry = false) => {
    if(!sourceFile || !selectionId) return Promise.resolve();
    const scope=[businessId,ownerScope?.ownerUserId,ownerScope?.document].join(":"),bound=selectionScopes.current.get(selectionId);
    if(bound && bound!==scope) {
      setSvcs([]);setErrorMsg(lang==="en"?"The account or business changed. Select the file again for this business.":"La cuenta o empresa ha cambiado. Selecciona de nuevo el archivo para esta empresa.");setPhase("error");
      return Promise.resolve();
    }
    selectionScopes.current.set(selectionId,scope);
    const key=[scope,selectionId].join(":");
    const generation=++extractionGeneration.current;
    setPhase("processing");setErrorMsg("");
    let run=automaticRuns.current.get(key);
    if(!run || retry && !automaticInFlight.current.has(key)) {
      // Explicit retry reuses the same server idempotency key, including ambiguous connection failures.
      automaticInFlight.current.add(key);
      run=interpretCatalogWithGoAi(businessId,aiText,sourceFile,true,ownerScope,selectionId);
      automaticRuns.current.set(key,run);
      void run.then(()=>automaticInFlight.current.delete(key),()=>automaticInFlight.current.delete(key));
      if(automaticRuns.current.size>2) automaticRuns.current.delete(automaticRuns.current.keys().next().value!);
    }
    return run.then(rows=>{if(generation===extractionGeneration.current)showCandidates(rows,sourceFile);},error=>{
      if(generation===extractionGeneration.current){setErrorMsg(catalogImportErrorMessage(error,true));setPhase("error");}
    });
  };
  useEffect(()=>{
    if(!automaticMenu || !isAi || !visible || !sourceFile || !selectionId || cameraMode || inputBusy || sourceBusy) return;
    void runMenuInterpretation();
    return ()=>{extractionGeneration.current++;};
  },[visible,businessId,ownerScope?.ownerUserId,ownerScope?.document,isAi,automaticMenu,selectionId,sourceFile,cameraMode,inputBusy,sourceBusy]);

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
    if (!selected.length) return;
    const invalid = selected.find(s => s.name.trim().length < 2 || s.name.trim().length > 120
      || !/^\d{1,6}(?:[,.]\d{1,2})?$/.test(s.priceInput.trim()) || Number(s.priceInput.replace(",", ".")) > 100000
      || (s.kind === "service" && (!/^\d{1,4}$/.test(s.durationInput.trim()) || Number(s.durationInput) < 1 || Number(s.durationInput) > 1440)));
    if (invalid) {
      const missing = invalid.name.trim().length < 2 || invalid.name.trim().length > 120
        ? (lang === "en" ? "name (2–120 characters)" : "nombre (2–120 caracteres)")
        : !/^\d{1,6}(?:[,.]\d{1,2})?$/.test(invalid.priceInput.trim()) || Number(invalid.priceInput.replace(",", ".")) > 100000
        ? (lang === "en" ? "price" : "precio") : (lang === "en" ? "service duration (1–1440 min)" : "duración del servicio (1–1440 min)");
      setReviewError(`${invalid.name || (lang === "en" ? "Item" : "Entrada")}: ${lang === "en" ? "check" : "revisa"} ${missing}.`);
      setSvcs(prev=>prev.map(row=>row.id===invalid.id?{...row,expanded:true}:row));
      return;
    }
    setReviewError("");
    setSaving(true);
    confirmPending.current=true;
    try {
      const existingMenu = existingServices.filter(service=>service.duration===0).map((service,index)=>({
        id:service.catalogId??`legacy_${index}`,title:service.name,catalogMetadata:{
          category:service.category,menuSectionOrder:service.menuSectionOrder,menuItemOrder:service.menuItemOrder,
          menuSourceOrder:service.menuSourceOrder,categoryConfirmed:service.categoryConfirmed,
        },
      }));
      const positions=assignCatalogMenuImportOrder(selected.map(row=>({category:row.category.trim()})),existingMenu);
      await onImport(selected.map((s,index) => ({ name: s.name.trim(), description: s.description,
        duration: s.kind === "product" ? 0 : Number(s.durationInput), price: Number(s.priceInput.replace(",", ".")), capacity: 1,
        kind: s.kind, category: s.category.trim(), variant: s.variant.trim(), categoryConfirmed: !!s.category.trim(),
        menuSectionOrder: positions[index].menuSectionOrder, menuItemOrder: positions[index].menuItemOrder,
        menuSourceOrder: positions[index].menuSourceOrder,
        ...(s.updateId?{updateId:s.updateId}:{}), ...(s.updateName?{updateName:s.updateName}:{}) })));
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
    phase === "ai_input" ? (lang === "en" ? "Import with GO IA" : (automaticMenu ? "Leer carta con GO IA" : "Importar con GO IA")) :
    phase === "url_input"  ? (lang === "en" ? "Import from link"   : "Importar desde enlace") :
    phase === "processing" ? (lang === "en" ? "Importing catalogue" : "Importando catálogo")     :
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

  const renderPrivacy = () => <>
      <GoPressable testID="catalog-ai-privacy" accessibilityRole="button" onPress={()=>setPrivacyOpen(v=>!v)} accessibilityState={{expanded:privacyOpen}} style={{minHeight:44,justifyContent:"center"}}>
        <Text style={{color:sourceColor,fontSize:14,fontWeight:"700"}}>{lang === "en" ? "Privacy and conditions" : "Privacidad y condiciones"}</Text>
      </GoPressable>
      {privacyOpen && <View testID="catalog-ai-privacy-content" style={{backgroundColor:CARD,padding:12,borderRadius:12,marginBottom:12}}>
        <Text style={{color:TEXT,fontSize:14,lineHeight:20}}>{lang === "en"
          ? "To prepare an editable catalogue, GO sends only your instructions and selected image, PDF pages or public web page content through its server to the current processor, OpenAI. Processing starts only after the action authorised on this screen. Choose only catalogue content and exclude unnecessary personal information. Cancel or remove the attachment before interpreting. The request uses store:false; this does not guarantee zero retention by the processor. GO IA can make mistakes: check names, prices, currency and allergens before saving. Interpretation does not save products or make reservations."
          : "Para preparar un catálogo editable, GO envía únicamente tus instrucciones y la imagen, las páginas del PDF o el contenido de la página web pública seleccionados, mediante su servidor al proveedor de procesamiento actual, OpenAI. El procesamiento solo comienza tras la acción autorizada en esta pantalla. Selecciona solo el catálogo y evita datos personales innecesarios. Puedes cancelar o quitar el adjunto antes de interpretar. La solicitud utiliza store:false; esto no garantiza retención cero por el proveedor. GO IA puede cometer errores: revisa nombres, precios, moneda y alérgenos antes de guardar. Interpretar no guarda productos ni realiza reservas."}</Text>
      </View>}
    </>;

  const renderAiInput = () => (
    <ScrollView style={s.urlScroll} contentContainerStyle={s.urlScrollContent}
      keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {(automaticMenu || isAi) && <>
        <Text testID="catalog-menu-consent" style={{color:TEXT,fontSize:14,lineHeight:20,marginBottom:6}}>{lang==="en"
          ? "By choosing Camera, Gallery or PDF, you authorise GO IA to process the file you accept automatically. For a link or instructions, processing starts when you press Interpret."
          : "Al elegir Cámara, Galería o PDF, autorizas a GO IA a procesar automáticamente el archivo que aceptes. Para un enlace o instrucciones, el procesamiento empieza al pulsar Interpretar."}</Text>
        {renderPrivacy()}
      </>}
      <View style={{gap:8,marginBottom:12}}>
        <GoPressable testID="catalog-ai-camera" accessibilityRole="button" disabled={inputBusy || !aiAvailable} onPress={()=>{setAiSource("file");return onChooseAiCamera?.();}} style={s.retryBtn}>
          <Feather name="camera" size={18} color={sourceColor}/><Text style={s.retryBtnTxt}>{lang === "en" ? "Take photo" : "Fotografiar"}</Text>
        </GoPressable>
        <GoPressable testID="catalog-ai-photo" accessibilityRole="button" disabled={inputBusy || !aiAvailable} onPress={()=>{setAiSource("file");return onChooseAiImage?.();}} style={s.retryBtn}>
          <Feather name="image" size={18} color={sourceColor}/><Text style={s.retryBtnTxt}>{lang === "en" ? "Choose from gallery" : "Seleccionar imagen de galería"}</Text>
        </GoPressable>
        <GoPressable testID="catalog-ai-pdf" accessibilityRole="button" disabled={inputBusy || !aiAvailable} onPress={()=>{setAiSource("file");return onChooseAiPdf?.();}} style={s.retryBtn}>
          <Feather name="file-text" size={18} color={sourceColor}/><Text style={s.retryBtnTxt}>{lang === "en" ? "Attach PDF" : "Adjuntar PDF"}</Text>
        </GoPressable>
        <GoPressable testID="catalog-ai-web" accessibilityRole="button" disabled={inputBusy || !aiAvailable} onPress={()=>{onRemoveAiFile?.();setAiSource("url");aiRequestId.current=undefined;}} style={s.retryBtn}>
          <Feather name="globe" size={18} color={sourceColor}/><Text style={s.retryBtnTxt}>{lang==="en"?"Public web link":"Enlace web público"}</Text>
        </GoPressable>
        <GoPressable testID="catalog-ai-instructions" accessibilityRole="button" disabled={inputBusy || !aiAvailable} onPress={()=>{onRemoveAiFile?.();setAiSource("text");aiRequestId.current=undefined;}} style={s.retryBtn}>
          <Feather name="edit-3" size={18} color={sourceColor}/><Text style={s.retryBtnTxt}>{lang==="en"?"Write or dictate instructions":"Escribir o dictar instrucciones"}</Text>
        </GoPressable>
      </View>
      {!!sourceFile && <View style={{ flexDirection:"row",alignItems:"center",gap:8,marginBottom:12 }}>
        <Text style={{color:TEXT,flex:1}}>{sourceFile.source === "pdf" ? "PDF" : (lang === "en" ? "Image" : "Imagen")} {lang === "en" ? "selected" : sourceFile.source === "pdf" ? "seleccionado" : "seleccionada"}</Text>
        <GoPressable disabled={inputBusy} accessibilityLabel={lang === "en" ? "Remove attachment" : "Quitar adjunto"} onPress={onRemoveAiFile} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
          <Feather name="x" size={18} color={GRAY}/>
        </GoPressable>
      </View>}
      {aiSource==="url" && <TextInput testID="catalog-ai-url" value={url} onChangeText={value=>{setUrl(value);aiRequestId.current=undefined;}}
        style={[s.svcNameInput,{marginBottom:12}]} accessibilityLabel={lang==="en"?"Public HTTPS catalogue link":"Enlace HTTPS público del catálogo"}
        placeholder="https://" placeholderTextColor={DIM} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={2048}/>}
      {(aiSource!=="file" || !automaticMenu) && <>
      <Text style={{color:TEXT,fontSize:14,marginBottom:6}}>{lang === "en" ? "Optional instructions · type or dictate" : "Instrucciones opcionales · escribe o dicta"}</Text>
      <TextInput testID="catalog-ai-text" style={[s.svcNameInput,{minHeight:88,textAlignVertical:"top",marginBottom:12}]}
        multiline maxLength={4000} value={aiText} onChangeText={value=>{aiRequestId.current=undefined;setAiText(value);}}
        placeholder={defaultKind === "product"
          ? (lang === "en" ? "Read the menu and preserve its categories and order" : "Lee la carta y conserva sus categorías y orden")
          : (lang === "en" ? "Read the services, prices and stated durations" : "Lee los servicios, precios y duraciones indicadas")}
        placeholderTextColor={DIM} accessibilityLabel={lang === "en" ? "Optional instructions" : "Instrucciones opcionales"}/>
      <Text testID="catalog-ai-consent-notice" style={{color:TEXT,fontSize:13,lineHeight:19,marginBottom:6}}>{lang === "en"
        ? "By pressing Interpret with GO IA, you authorise processing of the selected content."
        : "Al pulsar Interpretar con GO IA, autorizas el procesamiento del contenido seleccionado"}</Text>
      </>}
      {!aiAvailable && <Text accessibilityRole="alert" style={{ color: GRAY, fontSize: 13, marginBottom: 14 }}>
        {lang==="en"?"GO IA is unavailable. Try later or enter the catalogue manually. Nothing was sent or saved.":"GO IA no está disponible. Inténtalo más tarde o introduce el catálogo manualmente. No se ha enviado ni guardado nada."}
      </Text>}
      {(aiSource!=="file" || !automaticMenu) && <GoPressable testID="catalog-ai-interpret" accessibilityRole="button" onPress={handleAiInterpret}
        disabled={!aiAvailable || inputBusy || (aiSource==="url"?!url.trim():!aiText.trim()&&!sourceFile)}
        style={s.analyzeBtn}>
        <Feather name="message-circle" size={15} color="#fff" />
        <Text style={s.analyzeBtnTxt}>{lang === "en" ? "Interpret with GO IA" : "Interpretar con GO IA"}</Text>
      </GoPressable>}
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

  const renderProcessing = () => automaticMenu ? <View style={s.processingWrap}>
    <Text accessibilityLiveRegion="polite" testID="catalog-menu-processing" style={s.processingTitle}>{defaultKind==="product"?(lang==="en"?"GO IA is interpreting your menu…":"GO IA está interpretando tu carta…"):(lang==="en"?"GO IA is interpreting your catalogue…":"GO IA está interpretando tu catálogo…")}</Text>
  </View> : (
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

  // Preserve source order even when a category reappears later on the document.
  const reviewGroups = svcs.reduce<{category:string;rows:ExtractedSvc[]}[]>((groups,row) => {
    const category=row.groupCategory.trim(),last=groups.at(-1);
    if(last?.category===category) last.rows.push(row); else groups.push({category,rows:[row]});
    return groups;
  },[]);
  const moveReviewGroup = (rowId: string, delta: -1 | 1) => {
    const from = reviewGroups.findIndex(group => group.rows.some(row => row.id === rowId));
    const to = from + delta;
    if (from < 0 || to < 0 || to >= reviewGroups.length || saving) return;
    const next = [...reviewGroups];
    [next[from], next[to]] = [next[to], next[from]];
    let sourceOrder = 0;
    setSvcs(next.flatMap((group, menuSectionOrder) => group.rows.map((row, menuItemOrder) => ({
      ...row, groupCategory: group.category, menuSectionOrder, menuItemOrder, menuSourceOrder: sourceOrder++,
    }))));
  };
  const renderReview = () => (
    <Animated.View style={[s.reviewWrap, { opacity: fadeAnim }]}>
      <View style={s.reviewSubHeader}>
        <GoPressable testID="catalog-select-all" disabled={saving} onPress={toggleAll} style={s.reviewAction} accessibilityRole="button">
          <Text style={s.toggleAllTxt}>{allSelected ? (lang === "en" ? "Deselect all" : "Deseleccionar todo") : (lang === "en" ? "Select all" : "Seleccionar todo")}</Text>
        </GoPressable>
        <GoPressable testID="catalog-review-warning-toggle" onPress={()=>setShowWarning(v=>!v)} style={s.reviewAction}
          accessibilityRole="button" accessibilityState={{expanded:showWarning}}>
          <Text style={s.reviewHint}>{lang === "en" ? "Review notices" : "Avisos de revisión"}</Text>
        </GoPressable>
      </View>
      {showWarning && <Text style={s.reviewNotice} testID="catalog-review-warning">
        {lang === "en" ? "Check names, prices and currency. Unclear allergens require manual review. Nothing has been saved."
          : "Comprueba nombres, precios y moneda. Los alérgenos dudosos requieren revisión manual. Todavía no se ha guardado nada."}
      </Text>}
      {ocrInsufficient && <Text accessibilityRole="alert" testID="catalog-ocr-insufficient" style={s.reviewNotice}>
        {lang === "en" ? "Partial or uncertain OCR reading. Compare it with the original; this is not a completed import."
          : "Lectura OCR parcial o dudosa. Compárala con el original; no es una importación completa."}
      </Text>}
      {!!sourceFile && sourceFile.source==="image" && !isAi && onTryAi && <GoPressable
        testID="catalog-review-try-ai" disabled={saving} onPress={onTryAi} style={s.reviewAiAction}>
        <Text style={s.toggleAllTxt}>{lang === "en" ? "Interpret with GO IA" : "Interpretar con GO IA"}</Text>
      </GoPressable>}
      <ScrollView testID="catalog-review-scroll" style={s.reviewScroll} contentContainerStyle={s.reviewScrollContent}
        keyboardDismissMode="on-drag" showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
        {reviewGroups.map((group, groupIndex)=><View key={group.rows[0].id}>
          <View style={{flexDirection:"row",alignItems:"center",gap:4}}>
            <Text accessibilityRole="header" style={[s.categoryTitle,{flex:1}]}>{group.category || (lang === "en" ? "Uncategorized" : "Sin categoría")} · {group.rows.length}</Text>
            <GoPressable testID={`catalog-category-up-${groupIndex}`} accessibilityRole="button" accessibilityLabel={lang === "en" ? "Move category up" : "Subir categoría"}
              disabled={saving || groupIndex===0} onPress={()=>moveReviewGroup(group.rows[0].id,-1)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
              <Feather name="chevron-up" size={19} color={groupIndex===0?DIM:TEXT}/>
            </GoPressable>
            <GoPressable testID={`catalog-category-down-${groupIndex}`} accessibilityRole="button" accessibilityLabel={lang === "en" ? "Move category down" : "Bajar categoría"}
              disabled={saving || groupIndex===reviewGroups.length-1} onPress={()=>moveReviewGroup(group.rows[0].id,1)} style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}>
              <Feather name="chevron-down" size={19} color={groupIndex===reviewGroups.length-1?DIM:TEXT}/>
            </GoPressable>
          </View>
          {group.rows.map(svc => {
            const index=svcs.findIndex(v=>v.id===svc.id);
            const duplicate=existingServices.find(v=>(v.duration===0)===(svc.kind==="product") && v.name.trim().toLocaleLowerCase()===(svc.variant?`${svc.name.trim()} (${svc.variant.trim()})`:svc.name.trim()).toLocaleLowerCase());
            return <View key={svc.id} testID={`catalog-review-row-${index}`} style={[s.svcCard, !svc.selected && s.svcCardDimmed]}>
              <View style={s.compactRow}>
                <GoPressable testID={`catalog-select-${index}`} disabled={saving} onPress={() => toggleSvc(svc.id)} style={s.checkboxWrap}
                  accessibilityRole="checkbox" accessibilityLabel={`${lang === "en" ? "Select" : "Seleccionar"} ${svc.name}`} accessibilityState={{checked:svc.selected}}>
                  <View style={[s.checkbox, svc.selected && s.checkboxActive]}>{svc.selected && <Feather name="check" size={14} color="#fff" />}</View>
                </GoPressable>
                <View style={[s.namePriceRow, narrowRow && s.namePriceStack]}>
                  <TextInput testID={`catalog-name-${index}`} accessibilityLabel={lang === "en" ? "Item name" : "Nombre de la entrada"}
                    style={[s.compactName,{height:svc.nameHeight??44},narrowRow && {flexGrow:0,flexShrink:0,flexBasis:"auto"}]} value={svc.name} multiline maxLength={120}
                    onContentSizeChange={e=>{const height=Math.max(44,Math.ceil(e.nativeEvent.contentSize.height));if(Math.abs(height-(svc.nameHeight??44))>1)patchSvc(svc.id,{nameHeight:height});}}
                    onChangeText={v=>patchSvc(svc.id,{name:v})}
                    placeholder={lang === "en" ? "Name" : "Nombre"} placeholderTextColor={DIM} editable={!saving} />
                  <View style={[s.priceField,!svc.priceInput.trim() && {backgroundColor:"#FFF3B0",borderColor:"#9A6700",borderWidth:2},narrowRow && {maxWidth:"100%"}]}>
                    <TextInput testID={`catalog-price-${index}`} accessibilityLabel={`${lang === "en" ? "Price" : "Precio"} ${svc.name}`}
                      style={s.priceInput} value={svc.priceInput} onChangeText={v=>patchSvc(svc.id,{priceInput:v})}
                      keyboardType="decimal-pad" placeholder={lang==="en"?"Missing":"Falta"} placeholderTextColor={DIM} editable={!saving} selectTextOnFocus />
                    <Text style={s.metaUnit}>€</Text>
                  </View>
                </View>
                <GoPressable testID={`catalog-details-${index}`} accessibilityLabel={`${lang === "en" ? "Edit details" : "Editar detalles"} ${svc.name}`}
                  disabled={saving} accessibilityRole="button" accessibilityState={{expanded:svc.expanded===true}} style={s.rowAction}
                  onPress={()=>patchSvc(svc.id,{expanded:!svc.expanded})}><Feather name={svc.expanded?"chevron-up":"chevron-down"} size={19} color={TEXT}/></GoPressable>
              </View>
              {svc.expanded && <View style={s.detailFields}>
                {duplicate && <GoPressable testID={'catalog-duplicate-'+index} style={s.reviewAction}
                  onPress={()=>patchSvc(svc.id,{updateId:ownerScope&&!svc.updateId?catalogServiceId(businessId,duplicate):undefined,updateName:!ownerScope&&!svc.updateName?duplicate.name:undefined})}>
                  <Text style={s.reviewHint}>{svc.updateId||svc.updateName?(lang === "en" ? "Update existing · retain ID" : "Actualizar existente · conservar ID"):(lang === "en" ? "Already exists · skip. Tap to update." : "Ya existe · se omitirá. Pulsar para actualizar.")}</Text>
                </GoPressable>}
                <Text style={s.fieldLabel}>{lang === "en" ? "Category" : "Categoría"}</Text>
                <TextInput testID={`catalog-category-${index}`} accessibilityLabel={lang === "en" ? "Category" : "Categoría"} style={s.detailInput}
                  value={svc.category} onChangeText={value=>patchSvc(svc.id,{category:value,groupCategory:value,categoryConfirmed:!!value.trim()})}
                  editable={!saving} maxLength={80}/>
                <Text style={s.fieldLabel}>{lang === "en" ? "Description (optional)" : "Descripción (opcional)"}</Text>
                <TextInput testID={`catalog-description-${index}`} accessibilityLabel={lang === "en" ? "Description" : "Descripción"} style={s.detailInput}
                  value={svc.description} onChangeText={v=>patchSvc(svc.id,{description:v})} multiline editable={!saving} maxLength={1000}/>
                <Text style={s.fieldLabel}>{lang === "en" ? "Variant (optional)" : "Variante (opcional)"}</Text>
                <TextInput testID={`catalog-variant-${index}`} accessibilityLabel={lang === "en" ? "Variant" : "Variante"} style={s.detailInput}
                  value={svc.variant} onChangeText={v=>patchSvc(svc.id,{variant:v})} editable={!saving} maxLength={80}/>
                {defaultKind === "product" ? <Text style={s.reviewHint}>{lang === "en" ? "Product · no booking duration" : "Producto · sin duración de reserva"}</Text>
                  : <GoPressable testID={`catalog-kind-${index}`} style={s.reviewAction} onPress={()=>patchSvc(svc.id,{kind:svc.kind==="product"?"service":"product"})}>
                    <Text style={s.toggleAllTxt}>{svc.kind==="product"?(lang === "en" ? "Product · change to service" : "Producto · cambiar a servicio"):(lang === "en" ? "Service · change to product" : "Servicio · cambiar a producto")}</Text>
                  </GoPressable>}
                {svc.kind === "service" && <View style={s.svcMetaRow}>
                  <Text style={s.fieldLabel}>{lang === "en" ? "Duration (min)" : "Duración (min)"}</Text>
                  <TextInput testID={`catalog-duration-${index}`} accessibilityLabel={lang === "en" ? "Service duration in minutes" : "Duración del servicio en minutos"}
                    style={s.detailInput} value={svc.durationInput} onChangeText={v=>patchSvc(svc.id,{durationInput:v})} keyboardType="number-pad" editable={!saving}/>
                </View>}
                <GoPressable testID={`catalog-remove-${index}`} accessibilityRole="button" accessibilityLabel={`${lang === "en" ? "Remove" : "Eliminar"} ${svc.name}`}
                  disabled={saving} style={s.reviewAction} onPress={()=>removeSvc(svc.id)}><Text style={s.removeText}>{lang === "en" ? "Remove entry" : "Eliminar entrada"}</Text></GoPressable>
              </View>}
            </View>;
          })}
        </View>)}
        {!svcs.length && <Text style={s.emptyStateTxt}>{lang === "en" ? "No entries" : "Sin entradas"}</Text>}
      </ScrollView>
      {!!reviewError && <Text accessibilityRole="alert" style={s.reviewError}>{reviewError}</Text>}
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <GoPressable testID="catalog-cancel" disabled={saving} onPress={onClose} style={s.cancelBtn}>
          <Text style={s.cancelBtnTxt}>{lang === "en" ? "Cancel" : "Cancelar"}</Text>
        </GoPressable>
        <GoPressable testID="catalog-confirm" onPress={handleConfirm} busy={saving} disabled={selectedCount===0 || saving}
          style={[s.confirmBtn, (selectedCount===0 || saving) && s.confirmBtnDisabled]}>
          <Text style={s.confirmBtnTxt}>{lang === "en" ? `Confirm (${selectedCount})` : `Confirmar (${selectedCount})`}</Text>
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
        <Text style={s.retryBtnTxt}>{lang==="en"?"Interpret with GO IA":"Interpretar con GO IA"}</Text>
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
      {isAi && automaticMenu && sourceFile && <GoPressable testID="catalog-menu-retry" onPress={()=>runMenuInterpretation(true)} style={s.retryBtn}>
        <Text style={s.retryBtnTxt}>{lang==="en"?"Retry with this file":"Reintentar con este archivo"}</Text>
      </GoPressable>}
      {isAi && <GoPressable testID="catalog-source-change" onPress={() => setPhase("ai_input")} style={s.retryBtn}>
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
      transparent={false}
      presentationStyle="fullScreen"
      animationType="none"
      onRequestClose={()=>{if(cameraMode)onCameraClose?.();else if(!saving)onClose();}}
      statusBarTranslucent
    >
      {cameraMode && onCameraCaptured && onCameraClose ? <View style={{flex:1,paddingTop:insets.top,paddingBottom:insets.bottom,backgroundColor:"#111827"}}>
        <CatalogCameraCapture confirmPhoto={automaticMenu} onClose={onCameraClose} onCaptured={onCameraCaptured}/>
      </View> : <KeyboardAvoidingView style={s.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Animated.View
          style={[
            s.sheet,
            { paddingTop: insets.top + 4, transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Header */}
          <View style={s.header}>
            <View style={s.headerLeft}>
              <View style={[s.sourceIcon, { backgroundColor: sourceColor + "18" }]}>
                <Feather name={sourceIcon} size={15} color={sourceColor} />
              </View>
              <View style={{flex:1,minWidth:0}}>
                <Text style={s.headerTitle}>{phase === "review" ? `${svcs.length} ${lang === "en" ? "entries to review" : "entradas para revisar"}` : headerTitle}</Text>
                <Text style={s.headerSub}>{sourceLabelShort}</Text>
              </View>
            </View>
            <GoPressable disabled={saving} onPress={onClose} accessibilityRole="button" accessibilityLabel={lang === "en" ? "Close" : "Cerrar"} style={s.closeBtn}>
              <Feather name="x" size={22} color={GRAY} />
            </GoPressable>
          </View>

          <View style={s.divider} />

          {/* Body */}
          <View style={s.body}>
            {!!sourceError && <Text accessibilityRole="alert" style={s.reviewNotice}>{sourceError}</Text>}
            {sourceBusy ? renderProcessing() : <>{phase === "url_input"  && renderUrlInput()}
            {phase === "ai_input" && renderAiInput()}
            {phase === "processing" && renderProcessing()}
            {phase === "review"     && renderReview()}
            {phase === "error"      && renderError()}</>}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>}
    </Modal>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const baseStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: BG,
  },
  sheet: {
    backgroundColor: BG,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    flex: 1,
    minHeight: 0,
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
    paddingBottom: 6,
  },
  headerLeft:  { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  sourceIcon:  { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 16, fontWeight: "800", color: TEXT },
  headerSub:   { fontSize: 11, color: DIM, marginTop: 1 },
  closeBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.06)",
    alignItems: "center", justifyContent: "center",
  },
  divider: { height: 1, backgroundColor: BORDER },
  body:    { flex: 1, minHeight: 0 },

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
    backgroundColor: CARD,
    borderRadius: 12,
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
  reviewWrap: { flex: 1, minHeight: 0 },
  reviewSubHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 0,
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
  reviewScrollContent: { paddingHorizontal: 10, paddingBottom: 12 },
  svcCard: {
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 4,
    marginBottom: 6,
    shadowColor: "#000",
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  compactRow: { flexDirection: "row", alignItems: "center" },
  namePriceRow: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 },
  namePriceStack: { flexDirection: "column", alignItems: "stretch" },
  compactName: { flex: 1, minWidth: 0, color: TEXT, fontSize: 16, fontWeight: "600", paddingVertical: 8, paddingHorizontal: 2 },
  priceField: { flexDirection: "row", alignItems: "center", minWidth: 78, maxWidth: 112, borderWidth: 1, borderColor: BORDER, borderRadius: 8, paddingHorizontal: 5 },
  priceInput: { flex: 1, minWidth: 42, minHeight: 44, fontSize: 16, color: TEXT, fontWeight: "700", textAlign: "right", paddingVertical: 6 },
  rowAction: { width: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
  reviewAction: { minHeight: 44, justifyContent: "center" },
  reviewAiAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: BORDER },
  categoryTitle: { fontSize: 14, fontWeight: "800", color: TEXT, marginTop: 10, marginBottom: 6 },
  detailFields: { paddingHorizontal: 12, paddingBottom: 8, gap: 4 },
  detailInput: { borderWidth: 1, borderColor: BORDER, borderRadius: 8, color: TEXT, minHeight: 44, paddingHorizontal: 10, paddingVertical: 6, fontSize: 15 },
  fieldLabel: { color: TEXT, fontSize: 13, fontWeight: "600" },
  removeText: { color: "#B91C1C", fontSize: 14, fontWeight: "600" },
  reviewNotice: { color: "#714714", fontSize: 13, paddingHorizontal: 16, paddingVertical: 6 },
  reviewError: { color: "#B91C1C", fontSize: 13, paddingHorizontal: 12, paddingVertical: 6 },
  svcCardDimmed: { opacity: 0.45 },
  checkboxWrap: { width: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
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
    paddingHorizontal: 12, paddingTop: 8, backgroundColor: CARD,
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

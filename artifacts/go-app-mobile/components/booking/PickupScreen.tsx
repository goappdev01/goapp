import React, { useEffect, useRef, useState, useContext } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FOOD_PICKUP_CATEGORIES,
  PICKUP_PRICE_NOTICE,
  PICKUP_STATUS_LABELS,
  pickupLocalWindow,
  validatePickupDraft,
  repeatPickupOrder,
  pricePickupLines,
  pickupDecimal,
  type FoodPickupCategory,
  type PickupBusiness,
  type PickupDraft,
  type PickupOrder,
  type PickupLine,
  type PickupCommand,
} from "@workspace/api-zod";
import { GoPressable } from "@/components/ui/GoPressable";
import { GoNavigationFloating } from "@/components/ui/GoNavigationFloating";
import { GoScreenCloseSurface } from "@/components/ui/GoScreenCloseSurface";
import { GoCloseButton } from "@/components/ui/GoCloseButton";
import { GoNavigationHand } from "@/components/ui/GoNavigationHand";
import { readAuthSession } from "@/lib/authSession";
import {
  pickupErrorMessage,
  newPickupId,
  pickupClient,
  pickupDraftStore,
  scopePickupSnapshot,
  type PickupClient,
  type PickupCreate,
  type PickupDraftEnvelope,
  type PickupSnapshot,
} from "@/data/pickup";
import { PickupOrderCard } from "./PickupOrderCard";
import { PickupCatalogSelection } from "./PickupCatalogSelection";
import type { CatalogQuote } from "@/data/catalogAssociations";
const empty: PickupSnapshot = { businesses: [], orders: [], usuals: [] };
const money = (minor: number | null) =>
  minor === null
    ? "Por confirmar"
    : (minor / 100).toLocaleString("es-ES", {
        style: "currency",
        currency: "EUR",
      });
const fresh = (business: PickupBusiness): PickupDraft => ({
  version: 1,
  businessId: business.id,
  branchId: business.branchId,
  currency: "EUR",
  maxBudgetMinor: null,
  lines: [],
  notes: "",
  window: { startsAt: "", endsAt: "" },
});
export function PickupScreen({
  onBack,
  onClose,
  client: injected,
  userId: injectedUserId,
  preview,
  prepareOnly = false,
  prepareDraft,
  validatePreparedDraft,
  navigationRef,
  businessScope,
}: {
  onBack: () => void;
  onClose: () => void;
  client?: PickupClient;
  userId?: string;
  preview?: { snapshot: PickupSnapshot };
  prepareOnly?: boolean;
  prepareDraft?: (business: PickupBusiness) => PickupDraft;
  validatePreparedDraft?: (draft: PickupDraft) => void;
  /** Existing restaurant/sucursal scope; never a grant or a different order store. */
  businessScope?: string;
  navigationRef?: React.MutableRefObject<{
    back: () => void;
    close: () => void;
  } | null>;
}) {
  const insets = useSafeAreaInsets(),
    hand = useContext(GoNavigationHand);
  const previewDrafts = useRef(new Map<string, PickupDraftEnvelope>());
  const [userId, setUserId] = useState(injectedUserId ?? ""),
    [api, setApi] = useState<PickupClient | undefined>(injected);
  const [snapshot, setSnapshot] = useState(empty),
    [available, setAvailable] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<FoodPickupCategory | null>(null),
    [query, setQuery] = useState(""),
    [business, setBusiness] = useState<PickupBusiness | null>(null);
  const [draft, setDraft] = useState<PickupDraft | null>(null),
    [pending, setPending] = useState<PickupCreate | null>(null),
    [ready, setReady] = useState(false),
    [review, setReview] = useState(false),
    [showOrders, setShowOrders] = useState(false);
  const [quotes,setQuotes] = useState<Record<string,CatalogQuote|null>>({});
  const [day, setDay] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [budget, setBudget] = useState(""),
    [title, setTitle] = useState("");
  const [quantity, setQuantity] = useState("1"),
    [unit, setUnit] = useState<PickupLine["unit"]>("unit"),
    [preparation, setPreparation] = useState(""),
    [approximate, setApproximate] = useState(false);
  const generation = useRef(0),
    working = useRef(false),
    sendLock = useRef(false),
    store = useRef<ReturnType<typeof pickupDraftStore> | null>(null);
  const openedScope = useRef<string | null>(null);
  const guard = async (fn: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(
        pickupErrorMessage(e, "No se pudo completar la acción. Reintenta."),
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  };
  const reload = async (client = api) => {
    if (preview) {
      setSnapshot(scopePickupSnapshot(preview.snapshot,businessScope));
      return;
    }
    if (!client) return;
    const cap = await client.capabilities();
    setAvailable(cap.version === 1 && cap.available);
    setNotice(cap.reason ?? "");
    if (cap.available) setSnapshot(scopePickupSnapshot(await client.read(),businessScope));
    else setSnapshot(empty);
  };
  useEffect(() => {
    let active = true;
    if (preview) {
      setUserId(injectedUserId ?? "preview-user");
      setSnapshot(scopePickupSnapshot(preview.snapshot,businessScope));
      setAvailable(false);
      setNotice("");
      return () => {
        generation.current++;
      };
    }
    void (async () => {
      try {
        const session = injectedUserId
          ? { user: { id: injectedUserId } }
          : await readAuthSession();
        if (!session) throw Error("Inicia sesión para consultar tus encargos.");
        const client = injected ?? pickupClient(session.user.id);
        if (!active) return;
        setUserId(session.user.id);
        setApi(client);
        const cap = await client.capabilities();
        if (!active) return;
        setAvailable(cap.version === 1 && cap.available);
        setNotice(cap.reason ?? "");
        if (cap.available) {
          const data = await client.read();
          if (active) setSnapshot(scopePickupSnapshot(data,businessScope));
        }
      } catch (e) {
        if (active)
          setError(pickupErrorMessage(e, "No se pudo abrir recogida."));
      }
    })();
    return () => {
      active = false;
      generation.current++;
    };
  }, [injected, injectedUserId, preview, businessScope]);
  const change = (value: PickupDraft) => {
    if (pending) return;
    setDraft(value);
    setReview(false);
  };
  const open = async (b: PickupBusiness, repeated?: PickupDraft) => {
    if (working.current) return;
    await guard(async () => {
      if(businessScope&&b.id!==businessScope)throw Error("Este establecimiento no corresponde al pedido.");
      const version = ++generation.current;
      setReady(false);
      const memoryKey = b.id + ":" + b.branchId;
      const ds = preview
        ? {
            load: async () => previewDrafts.current.get(memoryKey) ?? null,
            save: async (envelope: PickupDraftEnvelope) => {
              previewDrafts.current.set(
                memoryKey,
                JSON.parse(JSON.stringify(envelope)),
              );
            },
          }
        : pickupDraftStore(userId, b.id, b.branchId);
      const prepared = prepareDraft?.(b);
      const saved = await ds.load();
      if (generation.current !== version) return;
      store.current = ds;
      setBusiness(b);
      setQuotes({});
      setDraft(
        saved?.pending
          ? saved.draft
          : (repeated ?? saved?.draft ?? prepared ?? fresh(b)),
      );
      setPending(saved?.pending ?? null);
      const d = saved?.pending
        ? saved.draft
        : (repeated ?? saved?.draft ?? prepared);
      if (d?.window.startsAt) {
        const format = (v: string, options: Intl.DateTimeFormatOptions) =>
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: b.config.timezone,
            ...options,
          }).format(new Date(v));
        setDay(
          format(d.window.startsAt, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }),
        );
        setFrom(
          format(d.window.startsAt, {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          }),
        );
        setTo(
          format(d.window.endsAt, {
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          }),
        );
      } else {
        setDay("");
        setFrom("");
        setTo("");
      }
      if (saved?.fields && !repeated) {
        setDay(saved.fields.day);
        setFrom(saved.fields.from);
        setTo(saved.fields.to);
        setBudget(saved.fields.budget);
      } else
        setBudget(
          d?.maxBudgetMinor == null ? "" : String(d.maxBudgetMinor / 100),
        );
      setReview(!!saved?.pending);
      setShowOrders(false);
      setReady(true);
    });
  };
  useEffect(()=>{
    if(!businessScope||!userId||(!available&&!preview)||business||showOrders||openedScope.current===businessScope+':'+userId)return;
    const branches=snapshot.businesses.filter(b=>b.config.enabled);
    if(branches.length===1){openedScope.current=businessScope+':'+userId;void open(branches[0]);}
  },[snapshot,businessScope,available,userId,preview]);
  const build = () => {
    if (!draft || !business) throw Error("Selecciona el comercio.");
    if (pending) return pending.draft;
    const amount = budget.trim().replace(",", ".");
    if (amount && !/^\d{1,6}(?:\.\d{1,2})?$/.test(amount))
      throw Error("Revisa el presupuesto máximo.");
    return validatePickupDraft({
      ...draft,
      window: pickupLocalWindow(day, from, to, business.config.timezone),
      maxBudgetMinor: amount ? Math.round(Number(amount) * 100) : null,
    });
  };
  const persist = async () => {
    if (!draft || !store.current) return;
    await store.current.save({
      version: 1,
      draft,
      pending,
      fields: { day, from, to, budget },
    });
    setNotice(
      preview
        ? "Borrador de prueba · No enviado."
        : "Borrador guardado en este dispositivo. Aún no se ha enviado.",
    );
  };
  const send = async () => {
    if (preview || prepareOnly) {
      setNotice(
        "El envío real está pendiente de habilitación. No se ha enviado ningún encargo.",
      );
      return;
    }
    if (sendLock.current || !api || !available || !store.current) return;
    sendLock.current = true;
    try {
      const checked = build();
      validatePreparedDraft?.(checked);
      const d = checked,
        operation = pending ?? {
          type: "create" as const,
          requestId: newPickupId(),
          orderId: newPickupId(),
          draft: d,
          confirmed: true as const,
        };
      await store.current.save({ version: 1, draft: d, pending: operation });
      setPending(operation);
      setDraft(d);
      const order = await api.send(operation);
      if (
        order.id !== operation.orderId ||
        order.customerId !== userId ||
        order.businessId !== d.businessId ||
        order.branchId !== d.branchId ||
        !Number.isSafeInteger(order.revision)
      )
        throw Error(
          "No se pudo confirmar la referencia del encargo. Reintenta con la misma referencia.",
        );
      setSnapshot((old) => ({
        ...old,
        orders: [order, ...old.orders.filter((o) => o.id !== order.id)],
      }));
      // Clear only AFTER the server has acknowledged the canonical order. Never delete an unconfirmed attempt.
      await store.current.save({
        version: 1,
        draft: fresh(business!),
        pending: null,
      });
      setPending(null);
      setDraft(null);
      setBusiness(null);
      setReview(false);
      setShowOrders(true);
      setNotice("Encargo enviado · " + PICKUP_STATUS_LABELS[order.status]);
    } finally {
      sendLock.current = false;
    }
  };
  const back = () => {
    if (busy) return;
    if (review && !pending) {
      setReview(false);
      return;
    }
    if (business) {
      void guard(async () => {
        await persist();
        setBusiness(null);
        setDraft(null);
        setReview(false);
        if(businessScope&&snapshot.businesses.filter(b=>b.config.enabled).length===1)onBack();
      });
      return;
    }
    if (showOrders) {
      setShowOrders(false);
      return;
    }
    if (category) {
      setCategory(null);
      return;
    }
    onBack();
  };
  const close = () => {
    if (busy) return;
    void guard(async () => {
      await persist();
      onClose();
    });
  };
  useEffect(() => {
    if (!navigationRef) return;
    navigationRef.current = { back, close };
    return () => {
      navigationRef.current = null;
    };
  });
  const editLine = (index: number, patch: Partial<PickupLine>) => {
    if (!draft || pending) return;
    change({
      ...draft,
      lines: draft.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    });
  };
  const action = async (
    order: PickupOrder,
    command: PickupCommand,
    key: string,
  ) => {
    if (!api) return;
    const result = await api.action(order, command, key);
    if (result.id !== order.id || result.revision <= order.revision)
      throw Error("No se ha confirmado el cambio. Recupera el estado.");
    setSnapshot((old) => ({
      ...old,
      orders: old.orders.map((o) => (o.id === result.id ? result : o)),
    }));
  };
  const add = (product?: PickupBusiness["products"][number]) => {
    if (!draft || pending) return;
    if (product && draft.lines.some((l) => l.productId === product.id)) {
      setError(
        "Este producto ya está en el encargo. Puedes cambiar su cantidad.",
      );
      return;
    }
    if (!product && !title.trim()) {
      setError("Escribe el producto que necesitas.");
      return;
    }
    change({
      ...draft,
      lines: [
        ...draft.lines,
        {
          id: newPickupId(),
          ...(product ? { productId: product.id } : {}),
          title: product?.title ?? title.trim(),
          quantity,
          unit: product?.unit ?? unit,
          approximate,
          preparation,
        },
      ],
    });
    setTitle("");
    setPreparation("");
  };
  const label = (value: string) => <Text style={s.label}>{value}</Text>;
  const button = (
    text: string,
    fn: () => void | Promise<void>,
    key: string,
    disabled = false,
  ) => (
    <GoPressable
      key={key}
      testID={key}
      disabled={disabled || busy}
      busy={busy}
      onPress={fn}
      style={[s.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={s.buttonText}>{text}</Text>
    </GoPressable>
  );
  const choices = snapshot.businesses.filter(
    (b) =>
      b.config.enabled &&
      (!category || b.config.categories.includes(category)) &&
      (!query ||
        [b.name, b.location].some((v) =>
          v.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
        )),
  );
  let reviewLines: ReturnType<typeof pricePickupLines> | null = null,priceError="";
  if(review&&draft&&business)try{reviewLines=pricePickupLines(draft.lines,business.config,business.products);}
  catch(cause){priceError=pickupErrorMessage(cause,"No se pudo comprobar el precio. Revisa los productos.");}
  const catalogueIncomplete = !!draft?.lines.some(line=>business?.products.find(p=>p.id===line.productId)?.requiresQuote
    && (!quotes[line.id]?.ready || quotes[line.id]?.businessId!==business.id));
  if(reviewLines)reviewLines=reviewLines.map(line=>{
    const q=quotes[line.id];return q?.ready?{...line,estimateMinor:Math.round(q.totalPrice*100*pickupDecimal(line.quantity)/1000)}:line;
  });
  let quoteStartsAt:string|undefined;
  if(business&&day&&from&&to)try{quoteStartsAt=pickupLocalWindow(day,from,to,business.config.timezone).startsAt;}catch{/* Date fields remain editable. */}
  const reviewTotal = reviewLines&&reviewLines.every(line=>line.estimateMinor!==null)
    ? reviewLines.reduce((sum,line)=>sum+line.estimateMinor!,0):null;
  return (
    <GoScreenCloseSurface
      as={KeyboardAvoidingView}
      testID="pickup-close-surface"
      automatic
      onClose={back}
      enabled={!busy}
      {...{ behavior: Platform.OS === "ios" ? "padding" as const : undefined }}
      style={[
        s.screen,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.heading}>
          {business?.name ??
            (showOrders ? "Mis encargos" : businessScope?"Pedido para recoger":"Supermercados y alimentación")}
        </Text>
        <Text style={s.hint}>
          {business
            ? "Recogida · " + business.config.timezone
            : "Encarga y recoge en tu comercio"}
        </Text>
      </View>
      {preview && (
        <Text testID="pickup-synthetic-banner" style={s.notice}>
          PRUEBA SINTÉTICA · Comercios ficticios · Sin envío
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      {!!notice && <Text style={s.notice}>{notice}</Text>}
      <ScrollView
        testID="pickup-scroll"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          s.content,
          { paddingBottom: insets.bottom + 180 },
        ]}
      >
        {showOrders ? (
          <>
            {!snapshot.orders.length && (
              <Text style={s.text}>Todavía no tienes encargos.</Text>
            )}
            {snapshot.orders.map((order) => (
              <PickupOrderCard
                key={order.id}
                order={order}
                merchant={false}
                onAction={(command, key) =>
                  guard(() => action(order, command, key))
                }
                onRepeat={async () => {
                  const b = snapshot.businesses.find(
                    (b) =>
                      b.id === order.businessId &&
                      b.branchId === order.branchId,
                  );
                  if (!b) {
                    setError("El comercio no está disponible.");
                    return;
                  }
                  await open(b, repeatPickupOrder(order));
                }}
                onSaveUsual={() =>
                  guard(async () => {
                    const id = "usual-" + order.id;
                    const usual = await api!.usual(
                      order,
                      "Pedido habitual",
                      id,
                      newPickupId(),
                    );
                    setSnapshot((old) => ({
                      ...old,
                      usuals: [
                        usual,
                        ...old.usuals.filter((u) => u.id !== usual.id),
                      ],
                    }));
                    setNotice("Pedido habitual guardado.");
                  })
                }
              />
            ))}
          </>
        ) : !business ? (
          <>
            <TextInput
              testID="pickup-search"
              accessibilityLabel="Buscar comercio"
              placeholder="Buscar comercio o localidad"
              placeholderTextColor="#94A3B8"
              value={query}
              onChangeText={setQuery}
              style={s.input}
            />
            {!businessScope&&<View style={s.wrap}>
              {FOOD_PICKUP_CATEGORIES.map((c) =>
                button(
                  c.emoji + " " + c.name,
                  () => setCategory(c.id),
                  "pickup-category-" + c.id,
                ),
              )}
            </View>}
            {!!category &&
              label(
                FOOD_PICKUP_CATEGORIES.find((c) => c.id === category)?.name ??
                  "Comercios",
              )}
            {choices.map((b) =>
              button(
                b.name + " · " + b.location,
                () => open(b),
                "pickup-business-" + b.id + "-" + b.branchId,
              ),
            )}
            {available && (category||businessScope) && !choices.length && (
              <Text style={s.text}>
                No hay comercios con recogida habilitada en esta sección.
              </Text>
            )}
            {snapshot.usuals.map((u) =>
              button(
                "Repetir · " + u.title,
                async () => {
                  const b = snapshot.businesses.find(
                    (b) =>
                      b.id === u.draft.businessId &&
                      b.branchId === u.draft.branchId,
                  );
                  if (b) await open(b, u.draft);
                  else setError("El comercio ya no está disponible.");
                },
                "pickup-usual-" + u.id,
              ),
            )}
            {button("Mis encargos", () => setShowOrders(true), "pickup-orders")}
          </>
        ) : draft && ready ? (
          <>
            {!!pending && (
              <Text style={s.notice}>
                El envío aún no se ha confirmado. Reintenta sin cambiar el
                encargo para evitar duplicados.
              </Text>
            )}
            {draft.lines.map((line, i) => (
              <View key={line.id} style={s.card}>
                {review ? (
                  <Text style={s.text}>
                    {line.quantity} {line.unit} · {line.title}
                    {line.approximate ? " (aprox.)" : ""}
                    {" · "+money(reviewLines?.[i]?.estimateMinor??null)}
                  </Text>
                ) : (
                  <>
                    {label("Producto")}
                    <TextInput
                      accessibilityLabel={"Producto " + (i + 1)}
                      editable={!pending && !line.productId}
                      style={s.input}
                      value={line.title}
                      onChangeText={(title) => editLine(i, { title })}
                    />
                    <View style={s.row}>
                      <TextInput
                        testID={"pickup-line-quantity-" + line.id}
                        accessibilityLabel={"Cantidad " + line.title}
                        editable={!pending}
                        keyboardType="decimal-pad"
                        value={line.quantity}
                        onChangeText={(quantity) => editLine(i, { quantity })}
                        style={[s.input, { width: 90 }]}
                      />
                      <Text style={s.text}>
                        {line.unit}
                        {line.approximate ? " · aprox." : ""}
                      </Text>
                      {button(
                        "Quitar",
                        () =>
                          change({
                            ...draft,
                            lines: draft.lines.filter(
                              (_, index) => index !== i,
                            ),
                          }),
                        "pickup-remove-" + line.id,
                        !!pending,
                      )}
                    </View>
                    <TextInput
                      testID={"pickup-line-preparation-" + line.id}
                      accessibilityLabel={"Preparación " + line.title}
                      placeholder="Preparación (opcional)"
                      placeholderTextColor="#94A3B8"
                      editable={!pending}
                      style={s.input}
                      value={line.preparation}
                      onChangeText={(preparation) =>
                        editLine(i, { preparation })
                      }
                    />
                  </>
                )}
                {!!line.preparation && review && (
                  <Text style={s.hint}>{line.preparation}</Text>
                )}
                {business.products.find(p=>p.id===line.productId)?.requiresQuote && <View pointerEvents={review||pending?"none":"auto"}>
                  <PickupCatalogSelection api={api} businessId={business.id} line={line} startsAt={quoteStartsAt}
                    onChange={quote=>{
                      setQuotes(old=>({...old,[line.id]:quote}));
                      if(!quote||pending)return;
                      const selectedAssociationIds=quote.selectedAssociationIds,offerMembershipIds=quote.editorOfferMembershipIds??[];
                      if(JSON.stringify(line.selectedAssociationIds??[])!==JSON.stringify(selectedAssociationIds)
                        ||JSON.stringify(line.offerMembershipIds??[])!==JSON.stringify(offerMembershipIds))
                        editLine(i,{selectedAssociationIds,offerMembershipIds});
                    }}/>
                </View>}
              </View>
            ))}
            {!review && !pending && (
              <>
                {business.config.freeText && (
                  <View style={s.card}>
                    {label("¿Qué necesitas?")}
                    <TextInput
                      accessibilityLabel="Producto libre"
                      placeholder="Producto"
                      placeholderTextColor="#94A3B8"
                      style={s.input}
                      value={title}
                      onChangeText={setTitle}
                    />
                    <View style={s.row}>
                      <TextInput
                        accessibilityLabel="Cantidad"
                        keyboardType="decimal-pad"
                        style={[s.input, { width: 90 }]}
                        value={quantity}
                        onChangeText={setQuantity}
                      />
                      <View style={s.wrap}>
                        {(["unit", "kg", "g", "litre"] as const).map((u) =>
                          button(u, () => setUnit(u), "pickup-unit-" + u),
                        )}
                      </View>
                    </View>
                    {button(
                      approximate ? "Cantidad aproximada ✓" : "Cantidad exacta",
                      () => setApproximate(!approximate),
                      "pickup-approximate",
                    )}
                    <TextInput
                      accessibilityLabel="Preferencias de preparación"
                      placeholder="Preparación (opcional)"
                      placeholderTextColor="#94A3B8"
                      style={s.input}
                      value={preparation}
                      onChangeText={setPreparation}
                    />
                    {button("Añadir producto", () => add(), "pickup-add")}
                  </View>
                )}
                {business.products
                  .filter(product=>!business.config.catalogIds||business.config.catalogIds.includes(product.id))
                  .filter((p) => p.active)
                  .map((p) =>
                    button(
                      p.title +
                        " · " +
                        money(p.priceMinor) +
                        (p.priceMinor === null
                          ? ""
                          : " / " + p.unit + " · orientativo"),
                      () => add(p),
                      "pickup-product-" + p.id,
                    ),
                  )}
                {label("Fecha y franja de recogida")}
                <Text style={s.hint}>
                  {business.config.windows
                    .map(
                      (w) =>
                        ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][
                          w.weekday
                        ] +
                        " " +
                        w.from +
                        "–" +
                        w.to,
                    )
                    .join(" · ")}
                </Text>
                <TextInput
                  testID="pickup-date"
                  accessibilityLabel="Fecha de recogida"
                  placeholder="AAAA-MM-DD"
                  placeholderTextColor="#94A3B8"
                  style={s.input}
                  value={day}
                  onChangeText={setDay}
                />
                <View style={s.row}>
                  <TextInput
                    testID="pickup-window-from"
                    accessibilityLabel="Desde"
                    placeholder="Desde HH:MM"
                    placeholderTextColor="#94A3B8"
                    style={[s.input, s.flex]}
                    value={from}
                    onChangeText={setFrom}
                  />
                  <TextInput
                    testID="pickup-window-to"
                    accessibilityLabel="Hasta"
                    placeholder="Hasta HH:MM"
                    placeholderTextColor="#94A3B8"
                    style={[s.input, s.flex]}
                    value={to}
                    onChangeText={setTo}
                  />
                </View>
                {label("Presupuesto máximo (opcional)")}
                <TextInput
                  testID="pickup-budget"
                  accessibilityLabel="Presupuesto máximo en euros"
                  placeholder="Sin límite indicado"
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  style={s.input}
                  value={budget}
                  onChangeText={setBudget}
                />
                {label("Observaciones")}
                <TextInput
                  testID="pickup-notes"
                  accessibilityLabel="Observaciones"
                  multiline
                  style={s.input}
                  value={draft.notes}
                  onChangeText={(notes) => change({ ...draft, notes })}
                />
              </>
            )}
            {review && (
              <>
                <Text style={s.text}>
                  {day} · {from}–{to}
                </Text>
                <Text style={s.text}>
                  Presupuesto máximo: {budget ? budget + " €" : "No indicado"}
                </Text>
                <Text testID="pickup-review-total" style={s.text}>Total orientativo: {money(reviewTotal)}</Text>
                {!!priceError&&<Text accessibilityRole="alert" style={s.error}>{priceError}</Text>}
                <Text style={s.text}>{draft.notes}</Text>
              </>
            )}
            <Text style={s.notice}>{PICKUP_PRICE_NOTICE}.</Text>
            <Text style={s.text}>
              Pago en el establecimiento. El comercio debe confirmar el encargo.
            </Text>
          </>
        ) : null}
      </ScrollView>
      <View
        style={[
          s.footer,
          {
            bottom: insets.bottom + 8,
            ...(hand === "left"
              ? { left: 92, right: 12 }
              : { left: 12, right: 92 }),
          },
        ]}
      >
        {business && draft
          ? review
            ? button(
                prepareOnly || preview
                  ? "Terminar revisión"
                  : pending
                    ? "Reintentar envío"
                    : "Confirmar encargo",
                () =>
                  guard(async () => {
                    if (prepareOnly || preview) {
                      const checked = build();
                      validatePreparedDraft?.(checked);
                      setNotice(
                        "Revisión completada. No se ha enviado ningún encargo. El envío real está pendiente de Nelson.",
                      );
                    } else await send();
                  }),
                "pickup-confirm",
                !available && !prepareOnly && !preview || !pending&&(!!priceError||catalogueIncomplete),
              )
            : button(
                "Revisar encargo",
                () =>
                  guard(async () => {
                    const next = build();
                    validatePreparedDraft?.(next);
                    setDraft(next);
                    await store.current?.save({
                      version: 1,
                      draft: next,
                      pending: null,
                    });
                    setReview(true);
                  }),
                "pickup-review",
                !draft.lines.length || catalogueIncomplete,
              )
          : button("Actualizar", () => guard(() => reload()), "pickup-reload")}
      </View>
      <GoNavigationFloating
        screenKey="food-pickup"
        vertical
        height={136}
        width={64}
        initialBottom={8}
      >
        <GoCloseButton
          testID="pickup-back"
          level="panel"
          accessibilityLabel="Volver"
          disabled={busy}
          onPress={back}
        />
        <GoCloseButton
          testID="pickup-close"
          level="container"
          accessibilityLabel="Cerrar recogida"
          disabled={busy}
          onPress={close}
        />
      </GoNavigationFloating>
    </GoScreenCloseSurface>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#101826" },
  header: { padding: 16 },
  heading: { fontSize: 24, fontWeight: "700", color: "#FFF" },
  hint: { fontSize: 14, color: "#CBD5E1" },
  text: { fontSize: 17, color: "#FFF" },
  label: { fontSize: 17, fontWeight: "600", color: "#FFF", marginTop: 8 },
  content: {
    padding: 12,
    gap: 12,
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
  },
  input: {
    backgroundColor: "#202D40",
    color: "#FFF",
    fontSize: 17,
    borderColor: "#92A3B8",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    minHeight: 48,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  flex: { flex: 1, minWidth: 110 },
  button: {
    backgroundColor: "#176B49",
    borderColor: "#82D3A3",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    minHeight: 48,
    justifyContent: "center",
    flexShrink: 1,
  },
  buttonText: {
    color: "#FFF",
    fontSize: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  card: {
    borderColor: "#5F9A79",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  error: { color: "#FFD2D2", paddingHorizontal: 16, fontSize: 15 },
  notice: {
    color: "#FDE68A",
    fontSize: 14,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  footer: { position: "absolute", gap: 8 },
});

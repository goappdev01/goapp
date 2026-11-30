/** Field-level copy for the shared eight-step assistant (Spanish/English). */
const fields: Record<string, [string, string]> = {
  businessName: ["Nombre del negocio", "Business name"], sector: ["Sector", "Sector"], activity: ["Actividad", "Activity"],
  phone: ["Teléfono fijo: revisa el número y el país/prefijo", "Landline: check the number and country/calling code"],
  mobile: ["Móvil: revisa el número y el país/prefijo", "Mobile: check the number and country/calling code"],
  whatsapp: ["WhatsApp: revisa el número y el país/prefijo", "WhatsApp: check the number and country/calling code"],
  location: ["Ubicación", "Location"], activeDays: ["Días de apertura", "Opening days"], schedule: ["Horario de apertura y cierre de los días seleccionados", "Opening and closing times for the selected days"],
  services: ["Al menos un servicio", "At least one service"], serviceName: ["Nombre del servicio", "Service name"],
  serviceDuration: ["Duración del servicio (mayor que cero)", "Service duration (greater than zero)"],
  servicePrice: ["Precio del servicio (cero o superior)", "Service price (zero or greater)"], serviceCapacity: ["Capacidad del servicio (entero mayor que cero)", "Service capacity (positive integer)"],
  spaces: ["Al menos un profesional o espacio con cantidad mayor que cero", "At least one professional or space with a positive quantity"],
  bookingReview: ["Revisar y guardar las condiciones de reserva", "Review and save the booking conditions"],
  paymentPolicy: ["Condiciones de pago", "Payment conditions"], approvalPolicy: ["Condiciones de aprobación", "Approval conditions"],
  cancelPolicy: ["Condiciones de cancelación", "Cancellation conditions"], deposit: ["Porcentaje de anticipo (entre 1 y 99)", "Deposit percentage (between 1 and 99)"],
  floorPlan: ["Plano del negocio con al menos un elemento", "Business floor plan with at least one element"],
  publishReview: ["Revisar y guardar el paso de publicación", "Review and save the publishing step"],
};
export function businessSetupValidationMessage(issues: string[], lang: string): string {
  if (issues.length === 1 && issues[0] === "location") return lang === "en"
    ? "Complete the location before continuing." : "Cumplimenta la ubicación antes de continuar.";
  if (!issues.length) return lang === "en" ? "Review and save this step before continuing." : "Revisa y guarda este paso antes de continuar.";
  const language = lang === "en" ? 1 : 0;
  return (language ? "Check the following fields before continuing:" : "Revisa los siguientes campos antes de continuar:")
    + "\n" + issues.map(issue => { const [key, index] = issue.split(":"); return "• " + (fields[key]?.[language] ?? key) + (index ? " (" + index + ")" : ""); }).join("\n");
}

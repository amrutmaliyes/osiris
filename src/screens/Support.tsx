// Port of mobile app/(tabs)/support.tsx (+ components/ui/TextArea.tsx): posts the form and
// screenshots to /support-tickets and shows the server's reference. Schools with tickets see
// the list first (components/support/MyTickets) and open the form from Raise ticket.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useApp } from "@/contexts/AppContext";
import { useAppTheme } from "@/contexts/ThemeContext";
import AmbientBackdrop from "@/components/common/AmbientBackdrop";
import Button from "@/components/ui/Button";
import ActivityIndicator from "@/components/ui/ActivityIndicator";
import { FontAwesome } from "@/components/ui/Icon";
import InputField from "@/components/ui/InputField";
import { appAlert } from "@/platform/alert";
import { supportService } from "@/services/api";
import { logger } from "@/utils/logger";
import { MyTickets } from "@/components/support/MyTickets";
import { refreshTickets, useTicketUpdates } from "@/utils/ticketUpdates";

const MAX_ATTACHMENTS = 5;

type FormData = { name: string; email: string; subject: string; description: string };
type FormField = keyof FormData;
type Attachment = { path: string; key: string; preview?: string; mimeType?: string };
const empty: FormData = { name: "", email: "", subject: "", description: "" };

export default function Support() {
  const theme = useAppTheme();
  const { colors } = theme;
  const { t } = useTranslation("support");
  const { partnerDetails } = useApp();
  const [formData, setFormData] = useState<FormData>(empty);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [errors, setErrors] = useState<Partial<Record<FormField, string>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [descFocused, setDescFocused] = useState(false);
  // Schools with tickets see the list first and open the form on demand;
  // a school with none (or whose tickets can't load) gets the form straight away.
  const { tickets, loaded: ticketsLoaded, error: ticketsError } = useTicketUpdates();
  const hasTickets = ticketsLoaded && tickets.length > 0;
  const [formOpen, setFormOpen] = useState(false);
  const showForm = hasTickets ? formOpen : ticketsLoaded || ticketsError;

  const validateField = (field: FormField, value: string, hasAttachments = attachments.length > 0): string => {
    const v = value.trim();
    switch (field) {
      case "name": return v ? "" : t("validation.nameRequired");
      case "email": return !v ? t("validation.emailRequired") : /\S+@\S+\.\S+/.test(v) ? "" : t("validation.emailInvalid");
      case "subject": return v ? "" : t("validation.subjectRequired");
      case "description":
        if (hasAttachments) return "";
        return !v ? t("validation.descriptionRequired") : v.length >= 10 ? "" : t("validation.descriptionTooShort");
    }
  };
  const validateForm = () => Object.fromEntries((Object.keys(empty) as FormField[]).map((f) => [f, validateField(f, formData[f])])) as Record<FormField, string>;
  const hasValidationErrors = Object.values(validateForm()).some(Boolean);

  const handleInputChange = (field: FormField, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: validateField(field, value) }));
  };

  const pickImages = async () => {
    try {
      const remaining = MAX_ATTACHMENTS - attachments.length;
      if (remaining <= 0) {
        appAlert.warning(t("alerts.limitReachedTitle"), t("alerts.limitReachedMessage", { max: MAX_ATTACHMENTS }));
        return;
      }
      const picked = await open({ multiple: true, filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif", "heic"] }] });
      const paths = (Array.isArray(picked) ? picked : picked ? [picked] : []).slice(0, remaining);
      if (!paths.length) return;
      const next = await Promise.all(paths.map(async (path, i) => {
        const ext = path.split(".").pop()?.toLowerCase();
        const b64 = await invoke<string>("read_as_base64", { source: path }).catch(() => "");
        const mimeType = `image/${ext === "jpg" ? "jpeg" : ext}`;
        return { path, key: `${path}-${Date.now()}-${i}`, mimeType, preview: b64 ? `data:${mimeType};base64,${b64}` : undefined };
      }));
      setAttachments((prev) => [...prev, ...next].slice(0, MAX_ATTACHMENTS));
      setErrors((prev) => ({ ...prev, description: "" }));
    } catch (e) {
      console.error("Image library error:", e);
      appAlert.warning(t("alerts.photosErrorTitle"), t("alerts.photosErrorMessage"));
    }
  };

  const removeAttachment = (key: string) => {
    setAttachments((prev) => {
      const next = prev.filter((a) => a.key !== key);
      if (next.length === 0) setErrors((e) => ({ ...e, description: validateField("description", formData.description, false) }));
      return next;
    });
  };

  const handleSubmit = async () => {
    const formErrors = validateForm();
    setErrors(formErrors);
    if (Object.values(formErrors).some(Boolean)) {
      appAlert.error(t("alerts.validationErrorTitle"), t("alerts.validationErrorMessage"));
      return;
    }
    setIsSubmitting(true);
    const result = await supportService.submit({
      name: formData.name.trim(), email: formData.email.trim(), subject: formData.subject.trim(), description: formData.description.trim(),
      attachments: attachments.map((a) => ({ path: a.path, mimeType: a.mimeType })),
    });
    setIsSubmitting(false);
    if (!result.data) {
      // Keep everything the user typed so they can retry once they're back online.
      logger.error("Support ticket failed", { status: result.status, message: result.error?.message });
      appAlert.error(t("alerts.sendFailedTitle"), t("alerts.sendFailedMessage"));
      return;
    }
    refreshTickets();
    appAlert.success(t("alerts.ticketRaisedTitle"), t("alerts.ticketRaisedMessage", { reference: result.data.reference }), [
      { text: t("common:ok"), onPress: () => { setFormData(empty); setAttachments([]); setErrors({}); setFormOpen(false); } },
    ]);
  };

  const muted = colors.textSecondary;
  const field = { marginBottom: 16 };
  const descError = attachments.length > 0 ? undefined : errors.description;
  const formTitle = { fontSize: 18, fontWeight: 700, color: colors.text };

  const partnerCard = partnerDetails ? (
    <section className="w-full self-center" style={{ maxWidth: 600, border: `1px solid ${colors.border}`, background: colors.surface, borderRadius: 12, padding: 16, marginBottom: 20 }}>
      <div className="flex-row items-center" style={{ marginBottom: 12 }}>
        {partnerDetails.logoUrl
          ? <img src={partnerDetails.logoUrl} alt="" style={{ width: 48, height: 48, borderRadius: 24, objectFit: "cover" }} />
          : <FontAwesome name="handshake-o" size={28} color={colors.primary} />}
        <div className="flex-1" style={{ marginLeft: 12 }}>
          <h1 style={{ fontSize: 16, fontWeight: 700, color: colors.text }}>{partnerDetails.partnerName}</h1>
          <p style={{ fontSize: 12, marginTop: 2, color: muted }}>{t("yourActivationPartner")}</p>
        </div>
      </div>
      <div style={{ gap: 8 }}>
        {([["phone", partnerDetails.phoneNo, (v: string) => v], ["map-marker", partnerDetails.address, (v: string) => v],
          ["id-card", partnerDetails.gst, (v: string) => t("gst", { value: v })], ["building", partnerDetails.cin, (v: string) => t("cin", { value: v })]] as const)
          .filter(([, v]) => !!v).map(([icon, v, fmt]) => (
            <div key={icon} className="flex-row items-center">
              <FontAwesome name={icon} size={14} color={muted} style={{ width: 20 }} />
              <p className="flex-1" style={{ fontSize: 14, color: colors.text }}>{fmt(v!)}</p>
            </div>
          ))}
      </div>
    </section>
  ) : null;

  // The ticket form, shown on its own for a school's first ticket or inside the
  // New ticket card once there is a list. Cancel keeps whatever was typed.
  const formFields = (
    <form noValidate onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
      <InputField label={t("fields.yourName")} placeholder={t("fields.yourNamePlaceholder")} value={formData.name} onChangeText={(v) => handleInputChange("name", v)} error={errors.name} containerStyle={field} autoComplete="name" />
      <InputField label={t("fields.emailAddress")} placeholder={t("fields.emailPlaceholder")} value={formData.email} onChangeText={(v) => handleInputChange("email", v)} error={errors.email} containerStyle={field} type="email" inputMode="email" autoComplete="email" />
      <InputField label={t("fields.subject")} placeholder={t("fields.subjectPlaceholder")} value={formData.subject} onChangeText={(v) => handleInputChange("subject", v)} error={errors.subject} containerStyle={field} />

      <div style={{ marginBottom: 8 }}>
        <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 6, color: colors.text }}>{t("attachments.label")}</p>
        <p style={{ fontSize: 13, lineHeight: "18px", marginBottom: 12, color: muted }}>{t("attachments.hint")}</p>
        <div className="flex-row flex-wrap" style={{ gap: 10, marginBottom: 12 }}>
          <Button title={t("attachments.choosePhotos")} onPress={() => void pickImages()} variant="outline" size="medium" fullWidth={false} style={{ minWidth: 140 }}
            leftIcon={<FontAwesome name="picture-o" size={16} color={colors.primary} />} />
        </div>
        {attachments.length > 0 && (
          <div className="flex-row overflow-x-auto [scrollbar-width:none]" style={{ marginBottom: 4, gap: 10, paddingTop: 10, paddingBottom: 4, paddingRight: 6 }}>
            {attachments.map((a) => (
              <div key={a.key}>
                {a.preview
                  ? <img src={a.preview} alt={a.path.split(/[\\/]/).pop()} style={{ width: 88, height: 88, borderRadius: 8, background: "#e0e0e0", objectFit: "cover" }} />
                  : <div style={{ width: 88, height: 88, borderRadius: 8, background: "#e0e0e0" }} />}
                <button type="button" onClick={() => removeAttachment(a.key)} aria-label={t("attachments.removeImage")} className="absolute flex"
                  style={{ top: -6, right: -6, background: "rgba(0,0,0,0.55)", borderRadius: 12, padding: 2 }}>
                  <FontAwesome name="times-circle" size={22} color="#fff" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="w-full" style={{ marginBottom: 24 }}>
        <label htmlFor="support-description" className="truncate" style={{ fontSize: 14, fontWeight: 500, color: muted, marginBottom: 8 }}>{t("fields.description")}</label>
        <div className="overflow-hidden" style={{ border: `1px solid ${descError ? colors.error : descFocused ? colors.primary : colors.border}`, borderRadius: 8, minHeight: 120, background: colors.surface }}>
          <textarea id="support-description" value={formData.description} placeholder={t("fields.descriptionPlaceholder")}
            aria-invalid={descError ? true : undefined} aria-describedby={descError ? "support-description-error" : undefined}
            onChange={(e) => handleInputChange("description", e.target.value)} onFocus={() => setDescFocused(true)} onBlur={() => setDescFocused(false)}
            className="w-full flex-1 resize-none bg-transparent outline-none placeholder:text-[var(--color-text-secondary)]"
            style={{ color: colors.text, padding: 16, paddingTop: 12, fontSize: 16, lineHeight: "24px", minHeight: 118, caretColor: colors.primary }} spellCheck={false} />
        </div>
        {descError && <p id="support-description-error" role="alert" style={{ fontSize: 12, marginLeft: 4, marginTop: 4, color: colors.error }}>{descError}</p>}
      </div>

      <Button type="submit" title={t("submit")} loading={isSubmitting} disabled={isSubmitting || hasValidationErrors} variant="primary" size="large" style={{ marginTop: 8 }} />
    </form>
  );

  return (
    <div className="h-full overflow-hidden">
      <AmbientBackdrop />
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none]" style={{ padding: 16 }}>
        {partnerCard}

        <MyTickets
          headerAction={hasTickets && !formOpen ? (
            <Button title={t("newTicket.raise")} onPress={() => setFormOpen(true)} variant="primary" size="medium" fullWidth={false}
              leftIcon={<FontAwesome name="plus" size={14} color={colors.background} />} />
          ) : null}
          beforeList={hasTickets && formOpen ? (
            <section style={{ border: `1px solid ${colors.primary}`, background: colors.surface, borderRadius: 16, padding: 16, marginBottom: 6 }}>
              <div className="flex-row items-center justify-between" style={{ marginBottom: 16 }}>
                <h2 style={formTitle}>{t("newTicket.title")}</h2>
                <button type="button" onClick={() => setFormOpen(false)} style={{ margin: -12, padding: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: colors.primary }}>{t("newTicket.cancel")}</span>
                </button>
              </div>
              {formFields}
            </section>
          ) : null}
        />

        {!ticketsLoaded && !ticketsError ? (
          <div style={{ marginTop: 24, marginBottom: 24 }} className="items-center"><ActivityIndicator color={colors.primary} /></div>
        ) : null}

        {showForm && !hasTickets ? (
          <div className="w-full self-center" style={{ maxWidth: 600 }}>
            <h2 style={formTitle}>{t("newTicket.firstTitle")}</h2>
            <p style={{ fontSize: 14, lineHeight: "20px", marginTop: 4, marginBottom: 20, color: muted }}>{t("newTicket.firstSubtitle")}</p>
            {formFields}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// Port of mobile components/people/PersonBar.tsx.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/components/ui/Button";
import { Ionicons } from "@/components/ui/Icon";
import InputField from "@/components/ui/InputField";
import Modal from "@/components/ui/Modal";
import { ThemedText } from "@/components/ui/ThemedText";
import { useAppTheme } from "@/contexts/ThemeContext";
import { signInPerson, type SignInResult } from "@/services/personSignIn";
import { getCurrentPerson, isPeopleSignInOn, setCurrentPerson, useOnUserChange } from "@/utils/currentUser";

const load = async () => ({ on: await isPeopleSignInOn(), person: await getCurrentPerson() });

/** "Who is using this device?" above the tabs. Only for schools that have added people; signing in stays optional. */
export function PersonBar() {
  const { colors } = useAppTheme();
  const { t } = useTranslation("progress");
  const state = useOnUserChange(load);
  const [isOpen, setIsOpen] = useState(false);
  const [id, setId] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<SignInResult, "ok"> | null>(null);

  if (!state?.on) return null;
  const { person } = state;

  const close = () => { setIsOpen(false); setId(""); setPin(""); setProblem(null); };
  const submit = async () => {
    if (busy || !id.trim() || !pin.trim()) return;
    setBusy(true);
    setProblem(null);
    const result = await signInPerson(id.trim(), pin.trim()).catch((): SignInResult => "failed");
    setBusy(false);
    if (result === "ok") return close();
    setPin("");
    setProblem(result);
  };

  return (
    <div className="shrink-0 flex-row items-center" style={{ gap: 8, padding: "4px 16px", background: colors.surface, borderBottom: `1px solid ${colors.border}` }}>
      <Ionicons name="person-circle-outline" size={20} color={colors.primary} />
      <ThemedText type="caption" numberOfLines={1} style={{ flex: 1 }}>
        {person ? [person.name, person.class].filter(Boolean).join(" · ") : t("people.nobody")}
      </ThemedText>
      <button type="button" onClick={() => (person ? void setCurrentPerson(null) : setIsOpen(true))} className="hover:brightness-125" style={{ padding: "6px 12px" }}>
        <ThemedText as="span" type="caption" style={{ color: colors.primary, fontWeight: 700 }}>{t(person ? "people.signOut" : "people.signIn")}</ThemedText>
      </button>

      <Modal visible={isOpen} onRequestClose={close} labelledBy="person-title">
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex w-full flex-col" style={{ maxWidth: 420, borderRadius: 16, padding: 20, background: colors.background }}>
          <ThemedText as="h2" id="person-title" type="subtitle">{t("people.title")}</ThemedText>
          <ThemedText type="caption" style={{ marginTop: 4, marginBottom: 12 }}>{t("people.hint")}</ThemedText>
          <InputField label={t("people.id")} value={id} onChangeText={setId} autoFocus />
          <InputField label={t("people.pin")} value={pin} onChangeText={setPin} inputMode="numeric" secureTextEntry maxLength={6} />
          {problem && <ThemedText type="caption" role="alert" style={{ color: colors.error, marginBottom: 8 }}>{t(`people.problem.${problem}`)}</ThemedText>}
          <div className="flex-row" style={{ gap: 12, marginTop: 8 }}>
            <Button title={t("people.cancel")} variant="outline" onPress={close} style={{ flex: 1 }} />
            <Button type="submit" title={t("people.signIn")} loading={busy} disabled={!id.trim() || !pin.trim()} style={{ flex: 1 }} />
          </div>
        </form>
      </Modal>
    </div>
  );
}

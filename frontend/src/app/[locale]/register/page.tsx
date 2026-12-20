"use client";
import { FormEvent, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Card, CardBody, Input } from "@heroui/react";
import { Link, useRouter } from "@/i18n/navigation";
import { errorCode, errorMessage, useConfirmMutation, useRegisterMutation, useResendCodeMutation } from "@/store/api";

export default function RegisterPage() {
  const t = useTranslations("auth");
  const tp = useTranslations("profile");
  const lang = useLocale();
  const router = useRouter();
  const [register, state] = useRegisterMutation();
  const [confirm, confirmState] = useConfirmMutation();
  const [resend, resendState] = useResendCodeMutation();
  const [form, setForm] = useState({ email: "", password: "", lastName: "", firstName: "", phone: "" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await register({ ...form, lang }).unwrap();
      setSentTo(res.email ?? form.email.toLowerCase());
    } catch (err) {
      setError(errorCode(err) === "DUPLICATE" ? t("emailTaken") : errorMessage(err));
    }
  };

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await confirm({ email: sentTo, code }).unwrap();
      router.push("/login");
    } catch (err) {
      setError(errorCode(err) === "CODE_INVALID" ? t("confirmFail") : errorMessage(err));
    }
  };

  const resendCode = async () => {
    setError("");
    try {
      await resend({ email: sentTo }).unwrap();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Card className='mx-auto mt-10 w-full max-w-[460px]'>
      <CardBody>
        {sentTo ? (
          <form onSubmit={submitCode} className='flex flex-col gap-4 p-2'>
            <h1 className='text-2xl font-semibold'>{t("confirmTitle")}</h1>
            <p>{t("registered", { email: sentTo })}</p>
            <Input
              label={t("code")}
              description={t("codeHint")}
              value={code}
              onValueChange={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
              isRequired
              inputMode='numeric'
              autoComplete='one-time-code'
            />
            {error && <p className='text-sm text-red'>{error}</p>}
            <Button type='submit' radius='sm' className='bg-orange-main text-white' isLoading={confirmState.isLoading}>
              {t("submitConfirm")}
            </Button>
            <Button type='button' variant='light' radius='sm' isLoading={resendState.isLoading} onPress={resendCode}>
              {t("resendCode")}
            </Button>
            <Link href='/login' className='text-orange-main'>{t("submitLogin")}</Link>
          </form>
        ) : (
          <form onSubmit={submit} className='flex flex-col gap-4 p-2'>
            <h1 className='text-2xl font-semibold'>{t("registerTitle")}</h1>
            <Input type='email' label={t("email")} value={form.email} onValueChange={set("email")} isRequired />
            <Input type='password' label={t("password")} description={t("passwordHint")} value={form.password}
              onValueChange={set("password")} isRequired minLength={8} autoComplete='new-password' />
            <Input label={tp("lastName")} value={form.lastName} onValueChange={set("lastName")} isRequired />
            <Input label={tp("firstName")} value={form.firstName} onValueChange={set("firstName")} isRequired />
            <Input type='tel' label={tp("phone")} value={form.phone} onValueChange={set("phone")} />
            {error && <p className='text-sm text-red'>{error}</p>}
            <Button type='submit' radius='sm' className='bg-orange-main text-white' isLoading={state.isLoading}>
              {t("submitRegister")}
            </Button>
            <p className='text-sm'>
              {t("haveAccount")} <Link href='/login' className='text-orange-main'>{t("submitLogin")}</Link>
            </p>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

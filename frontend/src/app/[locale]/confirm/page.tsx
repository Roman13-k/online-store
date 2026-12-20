"use client";
import { FormEvent, Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Card, CardBody, Input } from "@heroui/react";
import { Link, useRouter } from "@/i18n/navigation";
import { Loader } from "@/components/common";
import { errorCode, errorMessage, useConfirmMutation, useResendCodeMutation } from "@/store/api";

function ConfirmForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [confirm, confirmState] = useConfirmMutation();
  const [resend, resendState] = useResendCodeMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await confirm({ email, code }).unwrap();
      setOk(true);
      router.push("/login");
    } catch (err) {
      setError(errorCode(err) === "CODE_INVALID" ? t("confirmFail") : errorMessage(err));
    }
  };

  const resendCode = async () => {
    setError("");
    try {
      await resend({ email }).unwrap();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Card className='mx-auto mt-10 w-full max-w-[460px]'>
      <CardBody>
        <form onSubmit={submit} className='flex flex-col gap-4 p-2'>
          <h1 className='text-2xl font-semibold'>{t("confirmTitle")}</h1>
          <p>{t("confirmHint")}</p>
          <Input type='email' label={t("email")} value={email} onValueChange={setEmail} isRequired />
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
          {ok && <p className='text-green-700'>{t("confirmOk")}</p>}
          <Button type='submit' radius='sm' className='bg-orange-main text-white' isLoading={confirmState.isLoading}>
            {t("submitConfirm")}
          </Button>
          <Button type='button' variant='light' radius='sm' isLoading={resendState.isLoading} onPress={resendCode}>
            {t("resendCode")}
          </Button>
          <Link href='/login' className='text-orange-main'>{t("submitLogin")}</Link>
        </form>
      </CardBody>
    </Card>
  );
}

export default function ConfirmPage() {
  return (
    <Suspense fallback={<Loader />}>
      <ConfirmForm />
    </Suspense>
  );
}

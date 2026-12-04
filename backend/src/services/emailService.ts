import { config } from '../config';

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<boolean> {
  if (!config.RESEND_API_KEY || !config.RESEND_FROM_EMAIL) {
    console.error('[email] Resend não configurado: defina RESEND_API_KEY e RESEND_FROM_EMAIL na Vercel.');
    return false;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: config.RESEND_FROM_EMAIL,
      to: [to],
      subject: 'Redefinição de senha — Atalaia',
      text: 'Recebemos uma solicitação para redefinir a senha da sua conta administrativa do Atalaia.\n\nUse este link em até 30 minutos: ' + resetUrl + '\n\nSe você não solicitou a redefinição, ignore este e-mail.',
      html: '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h1>Redefinir senha</h1><p>Recebemos uma solicitação para redefinir a senha da sua conta administrativa do Atalaia.</p><p><a href="' + resetUrl + '" style="display:inline-block;padding:12px 18px;background:#2a3fd6;color:#fff;text-decoration:none;border-radius:6px">Criar nova senha</a></p><p>Este link expira em 30 minutos e só pode ser usado uma vez.</p><p>Se você não solicitou a redefinição, ignore este e-mail.</p></div>',
    }),
  });
  if (!response.ok) {
    console.error('[email] Resend recusou o envio (HTTP ' + response.status + ').');
    return false;
  }
  return true;
}

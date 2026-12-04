// EmailJS 的三项 ID 都属于可公开的前端配置，随站点一起发布即可；
// 163 邮箱地址与 SMTP 授权码只保存在 EmailJS 后台，不进入本仓库。
// 任意一项留空时，孔明灯照常放飞，只是不会寄出邮件。
const EMAILJS_FALLBACK = {
  publicKey: "",
  serviceId: "",
  templateId: ""
};

export const EMAILJS_CONFIG = {
  publicKey: import.meta.env.VITE_EMAILJS_PUBLIC_KEY || EMAILJS_FALLBACK.publicKey,
  serviceId: import.meta.env.VITE_EMAILJS_SERVICE_ID || EMAILJS_FALLBACK.serviceId,
  templateId: import.meta.env.VITE_EMAILJS_TEMPLATE_ID || EMAILJS_FALLBACK.templateId
};

export function isLanternMailConfigured() {
  const { publicKey, serviceId, templateId } = EMAILJS_CONFIG;
  return Boolean(publicKey && serviceId && templateId);
}

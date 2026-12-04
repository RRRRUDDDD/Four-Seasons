import { EMAILJS_CONFIG, isLanternMailConfigured } from "../config/emailConfig.js";

const EMAILJS_SEND_URL = "https://api.emailjs.com/api/v1.0/email/send";
const SEND_TIMEOUT_MS = 9000;

/**
 * 把孔明灯上的心愿文字寄到 EmailJS 模板里配置的收件邮箱。
 * 不阻塞放灯：调用方无需等待，失败时也只返回结果，不影响动画与统计。
 */
export async function sendLanternWish(text) {
  const wish = String(text ?? "").trim();
  if (!wish || !isLanternMailConfigured()) {
    return { ok: false, skipped: true };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);

  try {
    const res = await fetch(EMAILJS_SEND_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        service_id: EMAILJS_CONFIG.serviceId,
        template_id: EMAILJS_CONFIG.templateId,
        user_id: EMAILJS_CONFIG.publicKey,
        template_params: {
          // 心愿文字：兼容常见的模板变量命名，模板里用到哪个都行
          wish,
          message: wish,
          content: wish,
          text: wish,
          // EmailJS 自带模板的常用字段，避免邮件里出现空白占位
          title: "孔明灯心愿",
          name: "四季轮回 · 孔明灯",
          time: new Date().toLocaleString("zh-CN", { hour12: false })
        }
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.warn("[lantern-mail] EmailJS 拒绝了请求：", res.status, detail.slice(0, 200));
      return { ok: false, status: res.status };
    }
    return { ok: true };
  } catch (error) {
    console.warn("[lantern-mail] 心愿邮件发送失败：", error);
    return { ok: false, error };
  } finally {
    clearTimeout(timer);
  }
}

// MERIX SHOP: чекҳоро ба Telegram-и соҳиб мефиристад
// Secrets: BOT_TOKEN, ADMIN_ID, SECRET (танҳо ҳарф ва рақам)
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST,OPTIONS"};
const out = (t, s=200) => new Response(t, {status:s, headers:cors});
const enc = new TextEncoder();
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey("raw", key, {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
async function getUser(initData, token) {
  const p = new URLSearchParams(initData || ""), hash = p.get("hash");
  p.delete("hash");
  const s = [...p].map(([k,v]) => k+"="+v).sort().join("\n");
  const sig = await hmac(await hmac(enc.encode("WebAppData"), token), s);
  const hex = [...sig].map(b => b.toString(16).padStart(2,"0")).join("");
  if (hex !== hash || Date.now()/1000 - Number(p.get("auth_date")) > 86400) return null;
  try { return JSON.parse(p.get("user")); } catch { return null; }
}
const tg = (env, method, body) => fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`,
  body instanceof FormData ? {method:"POST", body}
  : {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)});

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, {headers:cors});

    if (url.pathname === "/setup") {
      if (url.searchParams.get("key") !== env.SECRET) return out("key нодуруст", 403);
      const r = await tg(env, "setWebhook", {url:url.origin+"/tg", secret_token:env.SECRET, allowed_updates:["callback_query"]});
      return out(await r.text());
    }

    if (url.pathname === "/order" && req.method === "POST") {
      const f = await req.formData();
      const u = await getUser(f.get("initData"), env.BOT_TOKEN);
      if (!u) return out("unauthorized", 401);
      const file = f.get("check");
      if (!file || typeof file === "string" || file.size > 10e6 || !file.type.startsWith("image/")) return out("bad file", 400);
      const c = k => String(f.get(k) || "").slice(0,150);
      const d = new FormData();
      d.append("chat_id", env.ADMIN_ID);
      d.append("caption", `🛒 Фармоиши нав\n\n📦 ${c("title")}\n🎮 ID бозӣ: ${c("pid")}\n💰 ${c("amount") || c("price")} ${c("cur") || "сомонӣ"}\n👤 ${u.first_name || ""} ${u.username ? "@"+u.username : ""}\n🆔 Telegram: ${u.id}\n🏦 ${c("bank") === "Sber" ? "Сбербанк" : "Душанбе Сити"}\n\n⚠️ Пулро дар Душанбе Сити санҷ, на танҳо аксро!`);
      d.append("reply_markup", JSON.stringify({inline_keyboard:[[
        {text:"✅ Қабул", callback_data:"ok:"+u.id}, {text:"❌ Рад", callback_data:"no:"+u.id}]]}));
      d.append("photo", file, file.name || "check.jpg");
      let r = await tg(env, "sendPhoto", d);
      if (!r.ok) {
        d.delete("photo"); d.append("document", file, file.name || "check");
        r = await tg(env, "sendDocument", d);
      }
      return r.ok ? out("ok") : out("telegram error", 502);
    }

    if (url.pathname === "/tg" && req.method === "POST") {
      if (req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.SECRET) return out("no", 403);
      const q = (await req.json()).callback_query;
      const m = q && /^(ok|done|no):(\d+)$/.exec(q.data || "");
      if (m && String(q.from.id) === String(env.ADMIN_ID)) {
        const [, act, id] = m;
        const title = ((q.message.caption || "").match(/📦 (.+)/) || [])[1] || "";
        const info = title ? `\n\n📦 ${title}` : "";
        const texts = {
          ok: "✅ Чеки шумо қабул шуд. Лутфан интизор шавед, фармоиш иҷро шуда истодааст..." + info,
          done: "🎉 Муваффақ! Фармоиши шумо иҷро шуд." + info + "\n\nТашаккур, боз биёед! 🛒",
          no: "❌ Фармоиши шумо рад шуд. Ба дастгирӣ нависед: @the_smertt" + info
        };
        const s = await tg(env, "sendMessage", {chat_id:id, text:texts[act]});
        await tg(env, "answerCallbackQuery", {callback_query_id:q.id, text: s.ok ? "Ба харидор хабар рафт" : "Ба харидор хабар нарафт (бот ба ӯ навишта наметавонад)"});
        const kb = act === "ok"
          ? [[{text:"🎉 Муваффақ", callback_data:"done:"+id}, {text:"❌ Рад", callback_data:"no:"+id}]]
          : [[{text: act === "done" ? "✅ Иҷро шуд" : "❌ Рад шуд", callback_data:"x:0"}]];
        await tg(env, "editMessageReplyMarkup", {chat_id:q.message.chat.id, message_id:q.message.message_id, reply_markup:{inline_keyboard:kb}});
      } else if (q) {
        await tg(env, "answerCallbackQuery", {callback_query_id:q.id});
      }
      return out("ok");
    }
    return out("MERIX SHOP bot кор мекунад");
  }
};

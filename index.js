const Parser = require("rss-parser");

const parser = new Parser();

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

const RSS_FEEDS = [
  {
    name: "РБК",
    url: "https://rssexport.rbc.ru/rbcnews/news/30/full.rss",
  },
  {
    name: "РИА Новости",
    url: "https://ria.ru/export/rss2/archive/index.xml",
  },
];

// -------------------------
// Telegram
// -------------------------

async function sendTelegramMessage(text) {
  const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      chat_id: CHAT_ID,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: false,
    }),
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }
}

// -------------------------
// Supabase
// -------------------------

async function saveNews(item) {
  const url = `${SUPABASE_URL}/rest/v1/news`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      title: item.title,
      link: item.link,
      source: item.source,
      published_at: item.date || null,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Supabase: ${error}`);
  }
}

// -------------------------
// Проверяем, есть ли новость
// -------------------------

async function newsExists(link) {
  const url =
    `${SUPABASE_URL}/rest/v1/news` +
    `?select=id` +
    `&link=eq.${encodeURIComponent(link)}` +
    `&limit=1`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Supabase check: ${error}`);
  }

  const data = await response.json();

  return data.length > 0;
}

// -------------------------
// Получаем новости
// -------------------------

async function getNews() {
  const allNews = [];

  for (const feed of RSS_FEEDS) {
    try {
      console.log(`Получаем новости: ${feed.name}`);

      const result = await parser.parseURL(feed.url);

      for (const item of result.items.slice(0, 5)) {
        if (!item.title || !item.link) {
          continue;
        }

        allNews.push({
          source: feed.name,
          title: item.title,
          link: item.link,
          date: item.pubDate || null,
        });
      }
    } catch (error) {
      console.error(
        `Ошибка RSS ${feed.name}:`,
        error.message
      );
    }
  }

  return allNews;
}

// -------------------------
// HTML escape
// -------------------------

function escapeHtml(text = "") {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// -------------------------
// Главная функция
// -------------------------

async function main() {
  console.log("Запуск агрегатора...");

  if (
    !BOT_TOKEN ||
    !CHAT_ID ||
    !SUPABASE_URL ||
    !SUPABASE_KEY
  ) {
    throw new Error(
      "Не заданы BOT_TOKEN, CHAT_ID, SUPABASE_URL или SUPABASE_KEY"
    );
  }

  const news = await getNews();

  console.log(`Получено новостей: ${news.length}`);

  let sent = 0;
  let skipped = 0;

  for (const item of news.slice(0, 10)) {
    try {
      // Проверяем, есть ли уже такая новость
      const exists = await newsExists(item.link);

      if (exists) {
        console.log(`Уже есть: ${item.title}`);
        skipped++;
        continue;
      }

      // Сохраняем в Supabase
      await saveNews(item);

      console.log(`Сохранено: ${item.title}`);

      // Формируем сообщение
      const message =
        `📰 <b>${escapeHtml(item.title)}</b>\n\n` +
        `Источник: ${escapeHtml(item.source)}\n` +
        `🔗 <a href="${escapeHtml(item.link)}">Читать полностью</a>`;

      // Отправляем в Telegram
      await sendTelegramMessage(message);

      console.log(`Отправлено в Telegram: ${item.title}`);

      sent++;

      // Небольшая пауза
      await new Promise(resolve =>
        setTimeout(resolve, 1000)
      );

    } catch (error) {
      console.error(
        `Ошибка обработки новости "${item.title}":`,
        error.message
      );
    }
  }

  console.log(
    `Готово. Отправлено: ${sent}, пропущено: ${skipped}`
  );
}

main().catch(error => {
  console.error("Критическая ошибка:", error);
  process.exit(1);
});

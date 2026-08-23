const Parser = require("rss-parser");

const parser = new Parser();

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;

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

async function getNews() {
  const allNews = [];

  for (const feed of RSS_FEEDS) {
    try {
      const result = await parser.parseURL(feed.url);

      for (const item of result.items.slice(0, 5)) {
        allNews.push({
          source: feed.name,
          title: item.title,
          link: item.link,
          date: item.pubDate,
        });
      }
    } catch (error) {
      console.error(`Ошибка RSS ${feed.name}:`, error.message);
    }
  }

  return allNews;
}

async function main() {
  if (!BOT_TOKEN || !CHAT_ID) {
    throw new Error("Не заданы BOT_TOKEN или CHAT_ID");
  }

  const news = await getNews();

  if (!news.length) {
    console.log("Новости не найдены");
    return;
  }

  for (const item of news.slice(0, 10)) {
    const message =
      `📰 <b>${escapeHtml(item.title)}</b>\n\n` +
      `Источник: ${escapeHtml(item.source)}\n` +
      `🔗 <a href="${item.link}">Читать полностью</a>`;

    await sendTelegramMessage(message);

    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  console.log(`Отправлено новостей: ${Math.min(news.length, 10)}`);
}

function escapeHtml(text = "") {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});

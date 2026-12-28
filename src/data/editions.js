// Three voices from the same winter. Each copy is an ordinary, editable book.
import { createBook, createPage } from "../state/schema.js";

const letters = {
  crane: {
    stock: "indigo",
    zh: {
      caption: "松汀，退潮后",
      title: "第二十七级",
      opening: "灯塔拆掉那天，我去领回一块木板。\n\n父亲守了四十年的灯。每晚换班，他在第二十七级停一停，弯下腰，把脸贴到墙上。小时候我也试过。墙里住着一列火车，总有许多小石子从车厢里漏下来。",
      poem: ["水声", "天还没亮\n鹤收起一条腿\n\n浅滩上只留一根针\n把月亮\n缝在了潮线以外"],
      letter: ["十二月十六日", "南枝，", "木板到了家，我才发现背面画着一棵树。沿年轮的小圆点，有人用铅笔写了三十二个日期。\n\n第一个是你出生的那天。", "秋"],
      quote: "我把耳朵贴上去，火车已经开远了。",
      end: "背面",
      closing: "天黑前，南枝提着一只旧茶壶过来。壶嘴上套了一截细铜管。她把管子抵在木板的钉眼里，吹了口气。\n\n我听见一串石子落下来的声音。她笑了。小时候，每晚七点，父亲总留出一分钟，听她背明天要交的书。",
      card: "第一夜，我们在松树下埋了一只茶壶。"
    },
    en: {
      caption: "Pine Inlet, after the tide",
      title: "The twenty-seventh step",
      opening: "The day they took the lighthouse down, I went to claim a plank.\n\nMy father kept the light for forty years. At each change of watch he paused on the twenty-seventh step and put his cheek to the wall. As a child I tried it too. A train lived in there. Little stones kept falling out of the wagons.",
      poem: ["Low water", "Before first light\na crane folds up one leg.\n\nOne needle left on the flats\nto stitch the moon\njust beyond the tide."],
      letter: ["16 December", "Anna,", "Only when I got the plank home did I find the tree drawn on the back. Somebody pencilled thirty-two dates in the little knots of the grain.\n\nThe first is your birthday.", "Lin"],
      quote: "I put my ear to the wood. The train had gone.",
      end: "On the other side",
      closing: "Just before dark Anna arrived carrying a teapot. A copper tube was fitted over its spout. She held it to a nail hole in the plank and blew.\n\nI heard a small cascade of stones. She laughed. At seven each evening my father had kept a minute free to hear her recite the lesson due next day.",
      card: "On the first night we buried a teapot under the pine."
    }
  },
  camellia: {
    stock: "rouge",
    zh: {
      caption: "花房标本，冬山茶",
      title: "花期簿",
      opening: "邮差把最后一封信送到了花房。他摘下帽子，读了一遍信封上的地址，又读了一遍。我们都看向窗外。\n\n灯塔已经拆了。原来该是第二十七级台阶的地方，此刻正好停着一只海鸥。",
      poem: ["雪夜", "剪刀落进雪里\n我蹲下去找\n\n枝头那一朵\n先我一步\n摸到了春天"],
      letter: ["十二月十八日", "守灯人先生，", "今年的第一朵花开在船进港的那天。我在花房等到七点，照旧念了一首诗。管子里一点回声也没有。\n\n这些年，您听得清吗？", "花房的小姑娘"],
      quote: "十七岁，我搬离海边。三十二岁，我搬了回来。",
      end: "回邮",
      closing: "信封里有一张摺得很小的纸。是我小时候忘得最厉害的那首诗。漏掉的字全让他补上了，红墨水，蝇头小楷。\n\n纸的背面，一行字写得很大，仿佛我还得隔着一整座花园去读它。\n\n听得清。再来一首。",
      card: "第二夜，壶里多了三枚山茶种子。"
    },
    en: {
      caption: "Glasshouse specimen, winter camellia",
      title: "A record of flowering",
      opening: "The postman brought the last letter to the glasshouse. He took off his hat, read the address aloud, then read it again. We both looked out.\n\nThe lighthouse was gone. A gull hung in the air exactly where the twenty-seventh step should have been.",
      poem: ["Snowfall", "My scissors slip into snow.\nI kneel to look.\n\nOne bloom\non the highest branch\nhas found spring already."],
      letter: ["18 December", "Dear keeper,", "The first flower this year opened the day the ship came in. I waited until seven and read you a poem, as usual. No echo in the pipe.\n\nAll those years, could you hear me?", "The girl in the glasshouse"],
      quote: "At seventeen I left the sea. At thirty-two I came back.",
      end: "By return post",
      closing: "Inside was a sheet of paper folded very small. The poem I had the most trouble with as a child. Every word I missed he had supplied in tiny letters in red ink.\n\nOn the back, a line written very large, as though I still had to read it across the garden.\n\nQuite clearly. One more, please.",
      card: "By the second night it held three camellia seeds."
    }
  },
  mariner: {
    stock: "ivory",
    zh: {
      caption: "东航道，距岸三海里",
      title: "回港",
      opening: "我们带回了岛上最后一盏灯。\n\n海图上已把它涂去。大副用橡皮擦得太用力，那一片海薄得透光。夜里我值班，无意间把图举到舷窗前，岸上万家灯火，恰好有一盏穿过那个小洞。",
      poem: ["航海日志", "北偏东三度\n晚七时\n风力二级\n\n姑娘念错了一个字\n全船静候\n她从头读起"],
      letter: ["十二月二十日", "秋，", "还记得灯塔下的传声管吗？拆塔前，我把另一头接到了码头。船上人都听见了。水手长说，第二遍读得好些。\n\n灯给你留在老地方了。", "江远"],
      quote: "大雾的日子，连港口也得靠耳朵去找。",
      end: "灯号",
      closing: "开春后，海图换了新版。船过松汀，一点黄光在低处亮起来。望远镜里，灯挂在花房门口，一块旧木板搭成了长凳，凳上坐着两个人。\n\n我拉了两声汽笛。一声问好，一声请她们往旁边挪一挪。",
      card: "第三夜，我们约好，谁先回来谁浇水。"
    },
    en: {
      caption: "Eastern channel, three miles offshore",
      title: "Home port",
      opening: "We brought back the last lamp from the island.\n\nIt had already been rubbed off the chart. The mate had worked so hard with his eraser that the sea there was thin as tissue. On watch I held the chart to the porthole. Of all the lights on shore, one shone exactly through the hole.",
      poem: ["Log entry", "Three degrees east of north\nSeven in the evening\nWind force two\n\nThe girl misses a word\nAll hands wait\nfor her to start again"],
      letter: ["20 December", "Lin,", "Remember the speaking tube under the tower? Before the demolition I ran the far end out to the pier. We all heard her. The boatswain liked the second reading better.\n\nI left the lamp in the usual place.", "Owen"],
      quote: "In a fog even a harbour has to be found by ear.",
      end: "Signals",
      closing: "In spring the new charts came. Off Pine Inlet a yellow light appeared low on shore. Through the glass I saw the lamp at the glasshouse door. A plank had been made into a bench. Two people sat there.\n\nI gave two blasts of the whistle. One for hello. One to ask them to move over.",
      card: "On the third we agreed. First one home waters them."
    }
  }
};

export function createEdition(preset, lang) {
  const zh = lang === "zh";
  const source = letters[preset.id];
  const story = source[lang];
  const { specimen } = preset;
  const author = zh ? specimen.authorZh : specimen.authorEn;
  const book = createBook({ presetId: preset.id, title: specimen[lang], author });
  const [date, salutation, text, signoff] = story.letter;
  const [title, verse] = story.poem;
  const number = { crane: "I", camellia: "II", mariner: "III" }[preset.id];
  Object.assign(book.interior, { labels: lang, scale: zh ? 1.25 : 1.18, leading: zh ? 1.7 : 1.55 });
  Object.assign(book.structure.pocket, {
    show: true, card: true, stock: source.stock, owner: author, note: story.card, edition: "27 · " + number
  });
  book.pages = [
    createPage("title", { imprint: (zh ? "灯塔来信" : "Letters from the Light") + "  ·  " + number }),
    createPage("plate", { motif: preset.motif, caption: story.caption }),
    createPage("chapter", { title: story.title, text: story.opening }),
    createPage("poem", { title, text: verse }),
    createPage("letter", { date, salutation, text, signoff }),
    createPage("quote", { text: story.quote }),
    createPage("chapter", { title: story.end, text: story.closing }),
    createPage("colophon", { text: zh ? "书衣的口袋里，还藏着一夜的故事。" : "One more night is tucked into the pocket inside the cover." })
  ];
  return book;
}
